"use server";

// Encounter saves. Permissions are checked here and again inside each
// transaction. Actions return fresh data instead of re-rendering the page, so
// a save never records an extra VIEW.
import { ForbiddenError, getCurrentSession, getEffectivePermissions, type Session } from "@/src/lib/auth";
import { ClinicalInputError } from "@/src/lib/clinical";
import type { ActionResult, ClinicalErrors } from "@/src/lib/clinical-format";
import type { DraftPayload, EncounterDetail } from "@/src/lib/encounter-format";
import { parseAmendment, parseDraft, parseNewVisit } from "@/src/lib/encounter-input";
import { addAmendment, createEncounter, getNoteAccess, loadEncounter, saveDraft, signEncounter } from "@/src/lib/encounters";
import { cancelTask, loadNoteTasks, orderTask } from "@/src/lib/encounter-tasks";
import { getOrganizationTimezone } from "@/src/lib/patients";
import type { NoteTasks } from "@/src/lib/task-format";
import { parseTaskOrder } from "@/src/lib/task-input";

const NO_EDIT = "You don't have permission to write visit notes.";
const NO_SIGN = "Only an authorized signer can sign this note.";

const invalid = (errors: ClinicalErrors) =>
  ({ ok: false, errors: { form: "Please fix the highlighted fields.", ...errors } }) as const;

async function withNoteEditor<T>(
  need: "edit" | "sign",
  what: string,
  run: (session: Session, timeZone: string) => Promise<ActionResult<T>>,
): Promise<ActionResult<T>> {
  const fail = (form: string): ActionResult<T> => ({ ok: false, errors: { form } });
  const session = await getCurrentSession();
  if (!session) return fail("You are not signed in.");
  const access = getNoteAccess(await getEffectivePermissions(session.userId, session.organizationId));
  if (!access.canEdit) return fail(NO_EDIT);
  if (need === "sign" && !access.canSign) return fail(NO_SIGN);

  try {
    return await run(session, await getOrganizationTimezone(session.organizationId));
  } catch (error) {
    if (error instanceof ClinicalInputError) {
      const errors: ClinicalErrors = { form: error.message };
      if (error.field !== "form") errors[error.field] = error.message;
      return { ok: false, errors };
    }
    if (error instanceof ForbiddenError) return fail(need === "sign" ? NO_SIGN : NO_EDIT);
    console.error(`Saving ${what} failed:`, error);
    return fail(`Couldn't save the ${what}. Please try again.`);
  }
}

export async function createEncounterAction(patientId: string, formData: FormData): Promise<ActionResult<string>> {
  return withNoteEditor("edit", "visit", async (session, timeZone) => {
    const parsed = parseNewVisit(formData, timeZone);
    if (!parsed.ok) return invalid(parsed.errors);
    return { ok: true, data: await createEncounter(session, patientId, parsed.input) };
  });
}

export async function saveDraftAction(
  patientId: string,
  encounterId: string,
  draft: DraftPayload,
  expectedUpdatedAt: string,
): Promise<ActionResult<EncounterDetail>> {
  return withNoteEditor("edit", "draft", async (session, timeZone) => {
    const parsed = parseDraft(draft, timeZone);
    if (!parsed.ok) return invalid(parsed.errors);
    const data = await saveDraft(session, patientId, encounterId, parsed.input, expectedUpdatedAt, timeZone);
    return { ok: true, data, notice: "Draft saved." };
  });
}

export async function signEncounterAction(
  patientId: string,
  encounterId: string,
  draft: DraftPayload,
  expectedUpdatedAt: string,
): Promise<ActionResult<EncounterDetail>> {
  return withNoteEditor("sign", "signature", async (session, timeZone) => {
    const parsed = parseDraft(draft, timeZone);
    if (!parsed.ok) return invalid(parsed.errors);
    const { encounter, addedProblems, visitCompleted } = await signEncounter(
      session,
      patientId,
      encounterId,
      parsed.input,
      expectedUpdatedAt,
      timeZone,
    );
    const problems = addedProblems.length > 0 ? ` Added to the problem list: ${addedProblems.join(", ")}.` : "";
    return { ok: true, data: encounter, notice: `Note signed and locked.${visitCompleted ? " The visit is completed." : ""}${problems}` };
  });
}

export async function addAmendmentAction(
  patientId: string,
  encounterId: string,
  formData: FormData,
): Promise<ActionResult<EncounterDetail>> {
  return withNoteEditor("edit", "amendment", async (session) => {
    const parsed = parseAmendment(formData);
    if (!parsed.ok) return invalid(parsed.errors);
    const data = await addAmendment(session, patientId, encounterId, parsed.input);
    return { ok: true, data, notice: "Amendment added." };
  });
}

// ─── Nurse tasks ────────────────────────────────────────────

/** Timed updates while a draft is open, so the nurse's notes appear by themselves. */
export async function loadNoteTasksAction(patientId: string, encounterId: string): Promise<ActionResult<NoteTasks>> {
  return withNoteEditor("edit", "tasks", async ({ organizationId }) => {
    if (!(await loadEncounter(organizationId, String(patientId), String(encounterId), true))) {
      return invalid({ form: "Visit not found." });
    }
    return { ok: true, data: await loadNoteTasks(organizationId, encounterId) };
  });
}

export async function orderTaskAction(
  patientId: string,
  encounterId: string,
  formData: FormData,
): Promise<ActionResult<NoteTasks>> {
  return withNoteEditor("edit", "task", async (session) => {
    const parsed = parseTaskOrder(formData);
    if (!parsed.ok) return invalid(parsed.errors);
    const data = await orderTask(session, String(patientId), String(encounterId), parsed.input);
    return { ok: true, data, notice: `Sent "${parsed.input.title}" to the Nurse Station.` };
  });
}

export async function cancelTaskAction(
  patientId: string,
  encounterId: string,
  taskId: string,
): Promise<ActionResult<NoteTasks>> {
  return withNoteEditor("edit", "task", async (session) => {
    const data = await cancelTask(session, String(patientId), String(encounterId), String(taskId));
    return { ok: true, data, notice: "Task cancelled." };
  });
}
