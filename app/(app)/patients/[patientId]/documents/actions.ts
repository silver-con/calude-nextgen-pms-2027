"use server";

// Documents tab saves. Permissions are checked inside each transaction. Actions
// return the fresh record instead of re-rendering the page, so a save never
// records an extra VIEW. Uploads go through app/api, not here.
import { ForbiddenError, getCurrentSession, type Session } from "@/src/lib/auth";
import { ClinicalInputError } from "@/src/lib/clinical";
import type { ActionResult } from "@/src/lib/clinical-format";
import type { Parsed } from "@/src/lib/clinical-input";
import type { DocumentItem, PriorAuthItem } from "@/src/lib/document-format";
import {
  parseApproval,
  parseApprovalEdit,
  parseDenial,
  parseDocumentForm,
  parsePriorAuthForm,
  parseSubmission,
} from "@/src/lib/document-input";
import { removeDocument, reviewDocument, updateDocument } from "@/src/lib/documents";
import { parseCancelReason, parseId } from "@/src/lib/lab-input";
import { todayIn } from "@/src/lib/patient-format";
import { getOrganizationTimezone } from "@/src/lib/patients";
import {
  addUsedUnit,
  approvePriorAuth,
  createPriorAuth,
  denyPriorAuth,
  editApproval,
  requestInfo,
  savePriorAuthDraft,
  submitPriorAuth,
} from "@/src/lib/prior-auths";

/** The record being changed, as the browser last saw it. */
export type RecordRef = { patientId: string; id: string; updatedAt: string };

const fail = (form: string) => ({ ok: false as const, errors: { form } });
const invalid = (errors: Record<string, string>) => ({
  ok: false as const,
  errors: { form: "Please fix the highlighted fields.", ...errors },
});

/** Runs a save for the signed-in user and turns known errors into messages. `today` is the clinic's date. */
async function save<T>(what: string, run: (session: Session, today: string) => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  const session = await getCurrentSession();
  if (!session) return fail("You are not signed in.");
  try {
    return await run(session, todayIn(await getOrganizationTimezone(session.organizationId)));
  } catch (error) {
    if (error instanceof ClinicalInputError) return { ok: false, errors: { form: error.message, [error.field]: error.message } };
    if (error instanceof ForbiddenError) return fail(`You don't have permission to change this ${what}.`);
    console.error(`Saving a ${what} failed:`, error);
    return fail(`Couldn't save the ${what}. Please try again.`);
  }
}

// ─── Documents ──────────────────────────────────────────────

function documentRef(ref: RecordRef) {
  const [patientId, documentId] = [parseId(ref.patientId), parseId(ref.id)];
  if (!patientId || !documentId) throw new ClinicalInputError("Document not found.");
  return { patientId, documentId, updatedAt: String(ref.updatedAt) };
}

export async function updateDocumentAction(ref: RecordRef, form: FormData): Promise<ActionResult<DocumentItem>> {
  return save("document", async (session, today) => {
    const parsed = parseDocumentForm(form, today);
    if (!parsed.ok) return invalid(parsed.errors);
    return { ok: true, data: await updateDocument(session, documentRef(ref), parsed.input) };
  });
}

export async function reviewDocumentAction(ref: RecordRef): Promise<ActionResult<DocumentItem>> {
  return save("document", async (session) => ({ ok: true, data: await reviewDocument(session, documentRef(ref)) }));
}

export async function removeDocumentAction(ref: RecordRef, reason: string): Promise<ActionResult<null>> {
  return save("document", async (session) => {
    const parsed = parseCancelReason(reason);
    if (!parsed.ok) return fail(parsed.errors.reason);
    await removeDocument(session, documentRef(ref), parsed.input);
    return { ok: true, data: null };
  });
}

// ─── Prior authorizations ───────────────────────────────────

type AuthResult = ActionResult<PriorAuthItem>;
const REQUEST = "prior authorization";

function authRef(ref: RecordRef) {
  const [patientId, authId] = [parseId(ref.patientId), parseId(ref.id)];
  if (!patientId || !authId) throw new ClinicalInputError("Prior authorization not found.");
  return { patientId, authId, updatedAt: String(ref.updatedAt) };
}

/** Creates a draft, or saves the one in `ref`. */
export async function savePriorAuthAction(patientId: string, ref: RecordRef | null, form: FormData): Promise<AuthResult> {
  return save(REQUEST, async (session) => {
    const parsed = parsePriorAuthForm(form);
    if (!parsed.ok) return invalid(parsed.errors);
    if (ref) return { ok: true, data: await savePriorAuthDraft(session, authRef(ref), parsed.input) };
    const id = parseId(patientId);
    if (!id) return fail("Patient not found.");
    return { ok: true, data: await createPriorAuth(session, id, parsed.input) };
  });
}

function saveStep<T>(
  parse: (today: string) => Parsed<T>,
  run: (session: Session, input: T, today: string) => Promise<PriorAuthItem>,
): Promise<AuthResult> {
  return save(REQUEST, async (session, today) => {
    const parsed = parse(today);
    if (!parsed.ok) return invalid(parsed.errors);
    return { ok: true, data: await run(session, parsed.input, today) };
  });
}

export async function submitAuthAction(
  ref: RecordRef,
  from: "DRAFT" | "PENDING_INFO" | "DENIED",
  form: FormData,
): Promise<AuthResult> {
  return saveStep(() => parseSubmission(form), (session, input) => submitPriorAuth(session, authRef(ref), from, input));
}

export async function requestInfoAction(ref: RecordRef, form: FormData): Promise<AuthResult> {
  return saveStep(() => parseSubmission(form), (session, input) => requestInfo(session, authRef(ref), input));
}

export async function approveAuthAction(ref: RecordRef, form: FormData): Promise<AuthResult> {
  return saveStep((today) => parseApproval(form, today), (session, input) => approvePriorAuth(session, authRef(ref), input));
}

export async function denyAuthAction(ref: RecordRef, form: FormData): Promise<AuthResult> {
  return saveStep((today) => parseDenial(form, today), (session, input) => denyPriorAuth(session, authRef(ref), input));
}

export async function editApprovalAction(ref: RecordRef, form: FormData): Promise<AuthResult> {
  return saveStep(
    (today) => parseApprovalEdit(form, today),
    (session, input, today) => editApproval(session, authRef(ref), input, today),
  );
}

export async function addUnitAction(ref: RecordRef): Promise<AuthResult> {
  return save(REQUEST, async (session, today) => ({ ok: true, data: await addUsedUnit(session, authRef(ref), today) }));
}
