// Encounters and SOAP notes. Every query is limited to the session's
// organization and to one patient. Every change is saved in one transaction
// with its AuditLog row, using the same patient lock and soap.edit check as the
// Clinical Profile. Database triggers freeze signed notes and set the amendment
// fields on the encounter, so this file never writes those fields.
import "server-only";
import type { Prisma } from "@/app/generated/prisma/client";
import { completeSignedVisit, lockNoteVisit } from "./appointments";
import { ForbiddenError, getEffectivePermissions, type Session } from "./auth";
import { audit, ClinicalInputError, diff, EDIT_CLINICAL, withPatientLock } from "./clinical";
import { localDateTimeIn } from "./clinical-input";
import {
  type EncounterDetail,
  type EncounterSummary,
  missingToSign,
  type Option,
  procedureTag,
} from "./encounter-format";
import type {
  AmendmentInput,
  DiagnosisInput,
  DraftInput,
  ProcedureInput,
  VisitHeaderInput,
} from "./encounter-input";
import { listProviders, VIEW_PATIENTS } from "./patients";
import { type DbClient, prisma } from "./prisma";
import { OPEN_TASK, openTasksText } from "./task-format";

export const VIEW_NOTES = "soap.view";
export const EDIT_NOTES = EDIT_CLINICAL;
/** With soap.edit, makes someone an authorized signer. */
export const SIGN_NOTES = "rx.prescribe";

const RESOURCE = "Encounter";
const UUID_PATTERN = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const NOT_FOUND = "Visit not found.";
const STALE_MESSAGE =
  "Someone else changed this note after you opened it. Copy anything you need, then reload the page to see the latest version.";

type Tx = Prisma.TransactionClient;
type Permissions = ReadonlySet<string>;

const personName = (user: { firstName: string; lastName: string }) => `${user.firstName} ${user.lastName}`;

export function getNoteAccess(permissions: Permissions) {
  const canView = permissions.has(VIEW_PATIENTS) && permissions.has(VIEW_NOTES);
  const canEdit = canView && permissions.has(EDIT_NOTES);
  return { canView, canEdit, canSign: canEdit && permissions.has(SIGN_NOTES) };
}

/** Drafts are visible only to people who can write notes. */
function visibleWhere(organizationId: string, patientId: string, includeDrafts: boolean): Prisma.EncounterWhereInput {
  return { organizationId, patientId, deletedAt: null, ...(includeDrafts ? {} : { status: { not: "DRAFT" } }) };
}

// ─── Loading ────────────────────────────────────────────────
// These record no audit entry: the pages record the VIEW with getPatientChart.

export async function listEncounters(
  organizationId: string,
  patientId: string,
  includeDrafts: boolean,
): Promise<EncounterSummary[]> {
  const live = { organizationId, deletedAt: null };
  const encounters = await prisma.encounter.findMany({
    where: visibleWhere(organizationId, patientId, includeDrafts),
    orderBy: [{ encounterDate: "desc" }, { id: "desc" }],
    select: {
      id: true,
      encounterDate: true,
      visitType: true,
      status: true,
      chiefComplaint: true,
      provider: { select: { firstName: true, lastName: true } },
      diagnoses: { where: live, orderBy: { sequence: "asc" }, select: { icd10Code: true } },
      procedures: {
        where: live,
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: { cptCode: true, modifier: true, units: true },
      },
    },
  });
  return encounters.map(({ encounterDate, provider, diagnoses, procedures, ...encounter }) => ({
    ...encounter,
    encounterDate: encounterDate.toISOString(),
    provider: personName(provider),
    icd10Codes: diagnoses.map(({ icd10Code }) => icd10Code),
    cptCodes: procedures.map(procedureTag),
  }));
}

export async function loadEncounter(
  organizationId: string,
  patientId: string,
  encounterId: string,
  includeDrafts: boolean,
  db: DbClient = prisma,
): Promise<EncounterDetail | null> {
  if (!UUID_PATTERN.test(patientId) || !UUID_PATTERN.test(encounterId)) return null;
  const live = { organizationId, deletedAt: null };
  const name = { select: { firstName: true, lastName: true } };
  const encounter = await db.encounter.findFirst({
    where: { ...visibleWhere(organizationId, patientId, includeDrafts), id: encounterId },
    select: {
      id: true,
      encounterDate: true,
      visitType: true,
      status: true,
      chiefComplaint: true,
      subjective: true,
      objective: true,
      assessment: true,
      plan: true,
      signedAt: true,
      updatedAt: true,
      location: { select: { id: true, name: true } },
      provider: { select: { id: true, firstName: true, lastName: true } },
      signedBy: name,
      diagnoses: {
        where: live,
        orderBy: { sequence: "asc" },
        select: { id: true, icd10Code: true, description: true, sequence: true, addToProblemList: true },
      },
      procedures: {
        where: live,
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: {
          id: true,
          cptCode: true,
          modifier: true,
          description: true,
          units: true,
          linkedDiagnosisSequence: true,
        },
      },
      amendments: {
        where: { organizationId },
        orderBy: { createdAt: "asc" },
        select: { id: true, reason: true, amendmentText: true, createdAt: true, amendedBy: name },
      },
    },
  });
  if (!encounter) return null;
  return {
    ...encounter,
    encounterDate: encounter.encounterDate.toISOString(),
    signedAt: encounter.signedAt?.toISOString() ?? null,
    signedBy: encounter.signedBy && personName(encounter.signedBy),
    updatedAt: encounter.updatedAt.toISOString(),
    provider: { id: encounter.provider.id, name: personName(encounter.provider) },
    amendments: encounter.amendments.map((amendment) => ({
      ...amendment,
      amendedBy: personName(amendment.amendedBy),
      createdAt: amendment.createdAt.toISOString(),
    })),
  };
}

/** Facilities a visit can be booked at, plus `keepId` (the current one) if given. */
export function listLocations(organizationId: string, keepId?: string): Promise<Option[]> {
  const active: Prisma.ClinicLocationWhereInput = { organizationId, isActive: true, deletedAt: null };
  return prisma.clinicLocation.findMany({
    where: keepId ? { OR: [active, { organizationId, id: keepId }] } : active,
    orderBy: [{ name: "asc" }, { id: "asc" }],
    select: { id: true, name: true },
  });
}

// ─── Saving ─────────────────────────────────────────────────

/** Reads permissions inside the transaction, so a revoked permission stops the save. */
export async function requireNoteAccess(tx: Tx, session: Session, need: "edit" | "sign") {
  const permissions = await getEffectivePermissions(session.userId, session.organizationId, tx);
  const required = [VIEW_PATIENTS, VIEW_NOTES, EDIT_NOTES, ...(need === "sign" ? [SIGN_NOTES] : [])];
  for (const key of required) if (!permissions.has(key)) throw new ForbiddenError(key);
}

/** The facility and provider must be active in this organization, or unchanged. */
export async function checkHeader(
  tx: Tx,
  organizationId: string,
  { locationId, providerId }: Pick<VisitHeaderInput, "locationId" | "providerId">,
  current?: { locationId: string; providerId: string },
) {
  if (locationId !== current?.locationId) {
    const location = await tx.clinicLocation.findFirst({
      where: { organizationId, id: locationId, isActive: true, deletedAt: null },
      select: { id: true },
    });
    if (!location) throw new ClinicalInputError("Choose a facility from the list.", "locationId");
  }
  if (providerId !== current?.providerId) {
    const providers = await listProviders(organizationId);
    if (!providers.some(({ id }) => id === providerId)) {
      throw new ClinicalInputError("Choose a provider from the list.", "providerId");
    }
  }
}

/**
 * Starts a draft and records its CREATE entry inside the caller's transaction.
 * `booked` is the facility and provider an appointment already has, which stay
 * valid even if they were deactivated since.
 */
export async function createDraft(
  tx: Tx,
  session: Session,
  patientId: string,
  input: VisitHeaderInput,
  booked?: { locationId: string; providerId: string },
): Promise<string> {
  const { organizationId } = session;
  await requireNoteAccess(tx, session, "edit");
  await checkHeader(tx, organizationId, input, booked);
  const row = await tx.encounter.create({ data: { organizationId, patientId, ...input } });
  await audit(tx, session, "CREATE", RESOURCE, row.id, {
    before: null,
    after: { patientId, ...input, encounterDate: input.encounterDate.toISOString(), status: row.status },
  });
  return row.id;
}

export async function createEncounter(session: Session, patientId: string, input: VisitHeaderInput): Promise<string> {
  return withPatientLock(session, patientId, (tx) => createDraft(tx, session, patientId, input));
}

async function loadCurrent(tx: Tx, organizationId: string, patientId: string, encounterId: string) {
  if (!UUID_PATTERN.test(encounterId)) throw new ClinicalInputError(NOT_FOUND);
  const live = { organizationId, deletedAt: null };
  const current = await tx.encounter.findFirst({
    where: { id: encounterId, organizationId, patientId, deletedAt: null },
    include: {
      diagnoses: { where: live, orderBy: { sequence: "asc" } },
      procedures: { where: live, orderBy: [{ createdAt: "asc" }, { id: "asc" }] },
    },
  });
  if (!current) throw new ClinicalInputError(NOT_FOUND);
  return current;
}

type Current = Awaited<ReturnType<typeof loadCurrent>>;

/** The note as recorded in the audit log. Row ids are left out: they carry no clinical meaning. */
function snapshot(note: Omit<DraftInput, "diagnoses" | "procedures"> & {
  diagnoses: Omit<DiagnosisInput, "id">[];
  procedures: Omit<ProcedureInput, "id">[];
}) {
  return {
    encounterDate: note.encounterDate.toISOString(),
    locationId: note.locationId,
    providerId: note.providerId,
    visitType: note.visitType,
    chiefComplaint: note.chiefComplaint,
    subjective: note.subjective,
    objective: note.objective,
    assessment: note.assessment,
    plan: note.plan,
    diagnoses: note.diagnoses.map(({ sequence, icd10Code, description, addToProblemList }) => ({
      sequence,
      icd10Code,
      description,
      addToProblemList,
    })),
    procedures: note.procedures.map(({ cptCode, modifier, description, units, linkedDiagnosisSequence }) => ({
      cptCode,
      modifier,
      description,
      units,
      linkedDiagnosisSequence,
    })),
  };
}

/** Rows removed in the editor are soft-deleted. An id from another visit is refused. */
function splitRows<T extends { id: string }, I extends { id: string | null }>(existing: T[], rows: I[]) {
  const byId = new Map(existing.map((row) => [row.id, row]));
  const kept = new Set<string>();
  for (const { id } of rows) {
    if (id === null) continue;
    if (!byId.has(id) || kept.has(id)) throw new ClinicalInputError(STALE_MESSAGE);
    kept.add(id);
  }
  return { byId, removed: existing.filter(({ id }) => !kept.has(id)).map(({ id }) => id) };
}

async function saveDiagnoses(tx: Tx, organizationId: string, encounterId: string, existing: Current["diagnoses"], rows: DiagnosisInput[]) {
  const { byId, removed } = splitRows(existing, rows);
  const isChanged = ({ id, ...row }: DiagnosisInput) => {
    const old = id === null ? undefined : byId.get(id);
    return !!old && diff({ ...old, createdAt: null, updatedAt: null, deletedAt: null }, row).keys.length > 0;
  };
  const changed = rows.filter(isChanged);
  // Sequence and code are unique among live rows, so swapping two rows would
  // collide halfway. Changed rows step out of the live set, then come back.
  const stepOut = [...removed, ...changed.map(({ id }) => id as string)];
  if (stepOut.length > 0) {
    await tx.encounterDiagnosis.updateMany({
      where: { organizationId, encounterId, id: { in: stepOut } },
      data: { deletedAt: new Date() },
    });
  }
  for (const { id, ...row } of changed) {
    await tx.encounterDiagnosis.update({
      where: { organizationId_id: { organizationId, id: id as string } },
      data: { ...row, deletedAt: null },
    });
  }
  for (const { id, ...row } of rows) {
    if (id === null) await tx.encounterDiagnosis.create({ data: { organizationId, encounterId, ...row } });
  }
}

async function saveProcedures(tx: Tx, organizationId: string, encounterId: string, existing: Current["procedures"], rows: ProcedureInput[]) {
  const { byId, removed } = splitRows(existing, rows);
  if (removed.length > 0) {
    await tx.encounterProcedure.updateMany({
      where: { organizationId, encounterId, id: { in: removed } },
      data: { deletedAt: new Date() },
    });
  }
  const now = Date.now();
  for (const [index, { id, ...row }] of rows.entries()) {
    if (id === null) {
      // Procedures are listed by creation time, so give new rows distinct times.
      await tx.encounterProcedure.create({
        data: { organizationId, encounterId, ...row, createdAt: new Date(now + index) },
      });
    } else if (diff({ ...byId.get(id), createdAt: null, updatedAt: null, deletedAt: null }, row).keys.length > 0) {
      await tx.encounterProcedure.update({ where: { organizationId_id: { organizationId, id } }, data: row });
    }
  }
}

/** Saves the draft and its UPDATE entry inside the caller's transaction. */
async function applyDraft(
  tx: Tx,
  session: Session,
  patientId: string,
  encounterId: string,
  input: DraftInput,
  expectedUpdatedAt: string,
  timeZone: string,
) {
  const { organizationId } = session;
  const current = await loadCurrent(tx, organizationId, patientId, encounterId);
  if (current.status !== "DRAFT") {
    throw new ClinicalInputError("This note is already signed and can't be changed. Reload the page, then add an amendment.");
  }
  if (current.updatedAt.toISOString() !== expectedUpdatedAt) throw new ClinicalInputError(STALE_MESSAGE);
  await checkHeader(tx, organizationId, input, current);

  // The editor works in minutes. Keep the stored seconds if the time was not edited.
  const encounterDate =
    localDateTimeIn(timeZone, current.encounterDate) === localDateTimeIn(timeZone, input.encounterDate)
      ? current.encounterDate
      : input.encounterDate;
  const { diagnoses, procedures, ...fields } = { ...input, encounterDate };
  const { keys, changes } = diff(snapshot(current), snapshot({ ...fields, diagnoses, procedures }));
  if (keys.length === 0) return;

  await saveDiagnoses(tx, organizationId, encounterId, current.diagnoses, diagnoses);
  await saveProcedures(tx, organizationId, encounterId, current.procedures, procedures);
  // Also moves updatedAt when only codes changed, which the stale check relies on.
  await tx.encounter.update({ where: { organizationId_id: { organizationId, id: encounterId } }, data: fields });
  await audit(tx, session, "UPDATE", RESOURCE, encounterId, changes);
}

async function reload(tx: Tx, organizationId: string, patientId: string, encounterId: string) {
  const encounter = await loadEncounter(organizationId, patientId, encounterId, true, tx);
  if (!encounter) throw new ClinicalInputError(NOT_FOUND);
  return encounter;
}

export async function saveDraft(
  session: Session,
  patientId: string,
  encounterId: string,
  input: DraftInput,
  expectedUpdatedAt: string,
  timeZone: string,
): Promise<EncounterDetail> {
  return withPatientLock(session, patientId, async (tx) => {
    await requireNoteAccess(tx, session, "edit");
    await applyDraft(tx, session, patientId, encounterId, input, expectedUpdatedAt, timeZone);
    return reload(tx, session.organizationId, patientId, encounterId);
  });
}

/**
 * Copies checked diagnoses to the problem list. Codes already Active or Chronic
 * are left alone, a Rule-out entry becomes Active, and anything else (not
 * listed, or resolved earlier) gets a new Active entry.
 */
async function copyToProblemList(tx: Tx, session: Session, patientId: string, diagnoses: DiagnosisInput[]) {
  const { organizationId, userId } = session;
  const added: string[] = [];
  for (const { icd10Code, description, addToProblemList } of diagnoses) {
    if (!addToProblemList) continue;
    const listed = await tx.patientProblem.findMany({
      where: { organizationId, patientId, icd10Code, deletedAt: null, status: { not: "RESOLVED" } },
      orderBy: { createdAt: "asc" },
      select: { id: true, status: true },
    });
    if (listed.some(({ status }) => status !== "RULE_OUT")) continue;

    if (listed.length > 0) {
      const { id } = listed[0];
      await tx.patientProblem.update({ where: { organizationId_id: { organizationId, id } }, data: { status: "ACTIVE" } });
      await audit(tx, session, "UPDATE", "PatientProblem", id, {
        before: { status: "RULE_OUT" },
        after: { status: "ACTIVE" },
      });
    } else {
      const problem = { icd10Code, description, status: "ACTIVE" as const };
      const row = await tx.patientProblem.create({
        data: { organizationId, patientId, recordedByUserId: userId, ...problem },
      });
      await audit(tx, session, "CREATE", "PatientProblem", row.id, { before: null, after: { patientId, ...problem } });
    }
    added.push(icd10Code);
  }
  return added;
}

/** Saves any unsaved edits, signs, and completes the linked visit. Nothing is saved if signing is refused. */
export async function signEncounter(
  session: Session,
  patientId: string,
  encounterId: string,
  input: DraftInput,
  expectedUpdatedAt: string,
  timeZone: string,
) {
  const { organizationId, userId } = session;
  return withPatientLock(session, patientId, async (tx) => {
    await requireNoteAccess(tx, session, "sign");
    const missing = missingToSign(input);
    if (missing.length > 0) throw new ClinicalInputError(`Fill in before signing: ${missing.join(", ")}.`);

    if (!UUID_PATTERN.test(encounterId)) throw new ClinicalInputError(NOT_FOUND);
    const visit = await lockNoteVisit(tx, organizationId, encounterId);
    await applyDraft(tx, session, patientId, encounterId, input, expectedUpdatedAt, timeZone);
    // The database has the final say. Any change to a task locks the note.
    const openTasks = await tx.encounterTask.findMany({
      where: { organizationId, encounterId, deletedAt: null, status: { in: OPEN_TASK } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { title: true },
    });
    if (openTasks.length > 0) throw new ClinicalInputError(`This note can't be signed yet. ${openTasksText(openTasks)}`);
    const signedAt = new Date();
    await tx.encounter.update({
      where: { organizationId_id: { organizationId, id: encounterId } },
      data: { status: "SIGNED", signedAt, signedByUserId: userId },
    });
    await audit(tx, session, "UPDATE", RESOURCE, encounterId, {
      before: { status: "DRAFT", signedAt: null, signedByUserId: null },
      after: { status: "SIGNED", signedAt: signedAt.toISOString(), signedByUserId: userId },
    });
    const addedProblems = await copyToProblemList(tx, session, patientId, input.diagnoses);
    const visitCompleted = visit !== null && (await completeSignedVisit(tx, session, visit));
    return { encounter: await reload(tx, organizationId, patientId, encounterId), addedProblems, visitCompleted };
  });
}

/** Appends an addendum. Triggers mark the encounter AMENDED and set the time. */
export async function addAmendment(
  session: Session,
  patientId: string,
  encounterId: string,
  input: AmendmentInput,
): Promise<EncounterDetail> {
  const { organizationId, userId } = session;
  return withPatientLock(session, patientId, async (tx) => {
    await requireNoteAccess(tx, session, "edit");
    const current = await loadCurrent(tx, organizationId, patientId, encounterId);
    if (current.status === "DRAFT") throw new ClinicalInputError("Only signed notes can be amended.");

    const { id: amendmentId } = await tx.encounterAmendment.create({
      data: { organizationId, encounterId, amendedByUserId: userId, ...input },
      select: { id: true },
    });
    const after = await tx.encounter.findFirstOrThrow({
      where: { id: encounterId, organizationId },
      select: { status: true, amendedAt: true, amendmentReason: true },
    });
    await audit(tx, session, "UPDATE", RESOURCE, encounterId, {
      before: {
        status: current.status,
        amendedAt: current.amendedAt?.toISOString() ?? null,
        amendmentReason: current.amendmentReason,
        amendmentId: null,
        amendmentText: null,
      },
      after: {
        status: after.status,
        amendedAt: after.amendedAt?.toISOString() ?? null,
        amendmentReason: after.amendmentReason,
        amendmentId,
        amendmentText: input.amendmentText,
      },
    });
    return reload(tx, organizationId, patientId, encounterId);
  });
}
