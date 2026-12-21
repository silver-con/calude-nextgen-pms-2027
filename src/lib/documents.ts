// Patient documents. Every query is limited to the session's organization and
// to one patient. Every change is saved in one transaction with its AuditLog
// row. The page VIEW is recorded by getPatientChart, and each file opened or
// downloaded by openDocument.
import "server-only";
import type { FileHandle } from "node:fs/promises";
import type { Prisma } from "@/app/generated/prisma/client";
import { recordAuditLog } from "./audit";
import { ForbiddenError, getEffectivePermissions, type Session } from "./auth";
import { audit, ClinicalInputError, diff } from "./clinical";
import { dateFromIso } from "./clinical-input";
import type { DocumentAccess, DocumentItem } from "./document-format";
import type { DocumentInput } from "./document-input";
import { deleteStoredFile, type FileType, newStorageKey, openStoredFile, writeStoredFile } from "./document-storage";
import { parseId } from "./lab-input";
import { toIsoDate } from "./patient-format";
import { EDIT_PATIENTS, VIEW_PATIENTS } from "./patients";
import { prisma } from "./prisma";

const DOCUMENT = "PatientDocument";
const NOT_FOUND = "Document not found.";
export const STALE_MESSAGE =
  "Someone else changed this after you opened it. Copy anything you need, then reload the page to see the latest version.";

export type Tx = Prisma.TransactionClient;

const personName = (user: { firstName: string; lastName: string }) => `${user.firstName} ${user.lastName}`;

/** Changes need patient.view too, because every save returns patient data. */
export function getDocumentAccess(permissions: Set<string>): DocumentAccess {
  const canView = permissions.has(VIEW_PATIENTS);
  const editsChart = permissions.has(EDIT_PATIENTS);
  const editsNotes = permissions.has("soap.edit");
  return {
    canView,
    canEdit: canView && (editsChart || editsNotes),
    canReview: canView && editsNotes,
    canManageAuths: canView && (editsChart || permissions.has("billing.manage")),
  };
}

/**
 * Runs one change in a transaction with the patient row locked, so stale checks
 * and "before" values stay accurate. Permissions are read inside the
 * transaction, so a revoked permission stops the save.
 */
export async function withDocumentLock<T>(
  session: Session,
  patientId: string,
  need: "canEdit" | "canReview" | "canManageAuths",
  work: (tx: Tx) => Promise<T>,
): Promise<T> {
  const { organizationId } = session;
  const id = parseId(patientId);
  if (!id) throw new ClinicalInputError("Patient not found.");
  return prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "Patient"
      WHERE "organizationId" = ${organizationId}::uuid AND "id" = ${id}::uuid AND "deletedAt" IS NULL
      FOR UPDATE`;
    if (locked.length === 0) throw new ClinicalInputError("Patient not found.");
    const access = getDocumentAccess(await getEffectivePermissions(session.userId, organizationId, tx));
    if (!access[need]) throw new ForbiddenError(need === "canReview" ? "soap.edit" : EDIT_PATIENTS);
    return work(tx);
  });
}

// ─── Loading ────────────────────────────────────────────────

const person = { select: { firstName: true, lastName: true } } as const;

const documentSelect = {
  id: true,
  title: true,
  category: true,
  documentDate: true,
  notes: true,
  fileName: true,
  mimeType: true,
  fileSizeBytes: true,
  uploadedBy: person,
  createdAt: true,
  reviewedBy: person,
  reviewedAt: true,
  updatedAt: true,
} satisfies Prisma.PatientDocumentSelect;

type DocumentRow = Prisma.PatientDocumentGetPayload<{ select: typeof documentSelect }>;

const toItem = (row: DocumentRow): DocumentItem => ({
  ...row,
  documentDate: toIsoDate(row.documentDate),
  uploadedBy: personName(row.uploadedBy),
  createdAt: row.createdAt.toISOString(),
  reviewedBy: row.reviewedBy && personName(row.reviewedBy),
  reviewedAt: row.reviewedAt?.toISOString() ?? null,
  updatedAt: row.updatedAt.toISOString(),
});

/** Newest document date first. */
export async function listDocuments(organizationId: string, patientId: string): Promise<DocumentItem[]> {
  const rows = await prisma.patientDocument.findMany({
    where: { organizationId, patientId, deletedAt: null },
    orderBy: [{ documentDate: "desc" }, { createdAt: "desc" }, { id: "desc" }],
    select: documentSelect,
  });
  return rows.map(toItem);
}

async function loadRow(tx: Tx, organizationId: string, patientId: string, documentId: string): Promise<DocumentRow> {
  const row = await tx.patientDocument.findFirst({
    where: { id: documentId, organizationId, patientId, deletedAt: null },
    select: documentSelect,
  });
  if (!row) throw new ClinicalInputError(NOT_FOUND);
  return row;
}

/**
 * Opens a document's file and records the VIEW or EXPORT entry. If the entry
 * can't be written, no file is returned. Null if the document is not this
 * patient's, or its file is missing. The caller must have checked patient.view
 * and must close the handle.
 */
export async function openDocument(
  session: Session,
  patientId: string,
  documentId: string,
  action: "VIEW" | "EXPORT",
): Promise<{ file: FileHandle; size: number; fileName: string; mimeType: string } | null> {
  const { organizationId } = session;
  const document = await prisma.patientDocument.findFirst({
    where: { id: documentId, organizationId, patientId, deletedAt: null, patient: { organizationId, deletedAt: null } },
    select: { id: true, fileName: true, mimeType: true, storageKey: true },
  });
  if (!document) return null;

  const file = await openStoredFile(document.storageKey);
  if (!file) {
    console.error(`The stored file for PatientDocument ${document.id} is missing.`);
    return null;
  }
  try {
    const { size } = await file.stat();
    await recordAuditLog({ action, resourceType: DOCUMENT, resourceId: document.id }, { session });
    return { file, size, fileName: document.fileName, mimeType: document.mimeType };
  } catch (error) {
    await file.close();
    throw error;
  }
}

// ─── Saving ─────────────────────────────────────────────────

/**
 * Writes the file, then saves the row and its audit entry. If the save fails,
 * the file is removed.
 */
export async function createDocument(
  session: Session,
  patientId: string,
  input: DocumentInput,
  upload: { bytes: Uint8Array; type: FileType; fileName: string },
): Promise<DocumentItem> {
  const { organizationId, userId } = session;
  const storageKey = newStorageKey(organizationId, patientId, upload.type);
  const file = { fileName: upload.fileName, mimeType: upload.type, fileSizeBytes: upload.bytes.length };

  // The file is written while the patient is locked, so nothing reaches the
  // disk for a patient in another organization or without permission.
  try {
    return await withDocumentLock(session, patientId, "canEdit", async (tx) => {
      const { id } = await tx.patientDocument.create({
        data: {
          ...input,
          ...file,
          documentDate: dateFromIso(input.documentDate),
          organizationId,
          patientId,
          storageKey,
          uploadedByUserId: userId,
        },
        select: { id: true },
      });
      await audit(tx, session, "CREATE", DOCUMENT, id, { before: null, after: { patientId, ...input, ...file } });
      await writeStoredFile(storageKey, upload.bytes);
      return toItem(await loadRow(tx, organizationId, patientId, id));
    });
  } catch (error) {
    // A lost connection can hide a commit that worked, so look before deleting.
    const saved = await prisma.patientDocument
      .findFirst({ where: { organizationId, storageKey }, select: { id: true } })
      .catch(() => ({ id: "unknown" }));
    if (!saved) await deleteStoredFile(storageKey);
    throw error;
  }
}

type DocumentRef = { patientId: string; documentId: string; updatedAt: string };

async function changeDocument<T>(
  session: Session,
  { patientId, documentId, updatedAt }: DocumentRef,
  need: "canEdit" | "canReview",
  work: (tx: Tx, current: DocumentRow) => Promise<T>,
): Promise<T> {
  return withDocumentLock(session, patientId, need, async (tx) => {
    const current = await loadRow(tx, session.organizationId, patientId, documentId);
    if (current.updatedAt.toISOString() !== updatedAt) throw new ClinicalInputError(STALE_MESSAGE);
    return work(tx, current);
  });
}

const rowKey = (organizationId: string, id: string) => ({ organizationId_id: { organizationId, id } });

export async function updateDocument(session: Session, ref: DocumentRef, input: DocumentInput): Promise<DocumentItem> {
  const { organizationId } = session;
  return changeDocument(session, ref, "canEdit", async (tx, current) => {
    const { title, category, documentDate, notes } = toItem(current);
    const { keys, changes } = diff({ title, category, documentDate, notes }, input);
    if (keys.length > 0) {
      await tx.patientDocument.update({
        where: rowKey(organizationId, current.id),
        data: { ...input, documentDate: dateFromIso(input.documentDate) },
      });
      await audit(tx, session, "UPDATE", DOCUMENT, current.id, changes);
    }
    return toItem(await loadRow(tx, organizationId, ref.patientId, current.id));
  });
}

export async function reviewDocument(session: Session, ref: DocumentRef): Promise<DocumentItem> {
  const { organizationId, userId } = session;
  return changeDocument(session, ref, "canReview", async (tx, current) => {
    if (current.reviewedAt) throw new ClinicalInputError("This document was already reviewed.");
    const reviewedAt = new Date();
    await tx.patientDocument.update({
      where: rowKey(organizationId, current.id),
      data: { reviewedAt, reviewedByUserId: userId },
    });
    await audit(tx, session, "UPDATE", DOCUMENT, current.id, {
      before: { reviewedAt: null, reviewedByUserId: null },
      after: { reviewedAt: reviewedAt.toISOString(), reviewedByUserId: userId },
    });
    return toItem(await loadRow(tx, organizationId, ref.patientId, current.id));
  });
}

/** Hides a misfiled document. The file stays on disk and the reason is in the audit log. */
export async function removeDocument(session: Session, ref: DocumentRef, reason: string): Promise<void> {
  await changeDocument(session, ref, "canEdit", async (tx, current) => {
    const deletedAt = new Date();
    await tx.patientDocument.update({ where: rowKey(session.organizationId, current.id), data: { deletedAt } });
    await audit(tx, session, "UPDATE", DOCUMENT, current.id, {
      before: { deletedAt: null },
      after: { deletedAt: deletedAt.toISOString(), removalReason: reason },
    });
  });
}
