"use server";

// Prescription saves. Permissions are checked here and again inside each
// transaction. Actions return the fresh prescription instead of re-rendering
// the page, so a save never records an extra VIEW.
import { ForbiddenError, getCurrentSession, getEffectivePermissions, type Session } from "@/src/lib/auth";
import { ClinicalInputError } from "@/src/lib/clinical";
import type { ActionResult, ClinicalErrors } from "@/src/lib/clinical-format";
import { parseCancelReason, parseId } from "@/src/lib/lab-input";
import { getOrganizationTimezone } from "@/src/lib/patients";
import {
  createPrescription,
  endPrescription,
  getRxAccess,
  markAccepted,
  savePrescriptionDraft,
  signPrescription,
} from "@/src/lib/prescriptions";
import type { RxPayload, RxSaved } from "@/src/lib/rx-format";
import { parseRx } from "@/src/lib/rx-input";

type Result = ActionResult<RxSaved>;

/** The prescription being changed, as the browser last saw it. */
export type RxRef = { patientId: string; rxId: string; updatedAt: string };

const NO_EDIT = "You don't have permission to write or change prescriptions.";
const NO_SIGN = "Only a prescribing provider can sign prescriptions.";
const NOT_FOUND = "Prescription not found.";

const fail = (form: string): Result => ({ ok: false, errors: { form } });

async function withRxEditor(
  need: "edit" | "sign",
  what: string,
  run: (session: Session, timeZone: string) => Promise<Result>,
): Promise<Result> {
  const session = await getCurrentSession();
  if (!session) return fail("You are not signed in.");
  const access = getRxAccess(await getEffectivePermissions(session.userId, session.organizationId));
  if (!access.canEdit) return fail(NO_EDIT);
  if (need === "sign" && !access.canSign) return fail(NO_SIGN);

  try {
    return await run(session, await getOrganizationTimezone(session.organizationId));
  } catch (error) {
    if (error instanceof ClinicalInputError) {
      const errors: ClinicalErrors = { form: error.message };
      if (error.field !== "form") errors[error.field === "providerId" ? "prescriberId" : error.field] = error.message;
      return { ok: false, errors };
    }
    if (error instanceof ForbiddenError) return fail(need === "sign" ? NO_SIGN : NO_EDIT);
    console.error(`Saving ${what} failed:`, error);
    return fail(`Couldn't save the ${what}. Please try again.`);
  }
}

/** Creates a draft, or saves the one in `draft`. */
export async function saveRxAction(
  patientId: string,
  draft: { rxId: string; updatedAt: string } | null,
  payload: RxPayload,
): Promise<Result> {
  return withRxEditor("edit", "prescription", async (session) => {
    const parsed = parseRx(payload);
    if (!parsed.ok) return { ok: false, errors: { form: "Please fix the highlighted fields.", ...parsed.errors } };
    const rxId = draft && parseId(draft.rxId);
    if (draft && !rxId) return fail(NOT_FOUND);
    const data =
      draft && rxId
        ? await savePrescriptionDraft(session, patientId, rxId, parsed.input, draft.updatedAt)
        : await createPrescription(session, patientId, parsed.input);
    return { ok: true, data, notice: `${data.prescription.rxNumber} saved as a draft.` };
  });
}

/** Signs a saved draft. An empty `medicationId` adds a new medication. */
export async function signRxAction(rx: RxRef, medicationId: string): Promise<Result> {
  return withRxEditor("sign", "signature", async (session, timeZone) => {
    const rxId = parseId(rx.rxId);
    if (!rxId) return fail(NOT_FOUND);
    const medication = medicationId ? parseId(medicationId) : null;
    if (medicationId && !medication) return fail("Choose a medication from the list.");
    const data = await signPrescription(session, rx.patientId, rxId, rx.updatedAt, medication, timeZone);
    return {
      ok: true,
      data,
      notice: `${data.prescription.rxNumber} signed. ${data.prescription.medicationName} is active on the Clinical Profile.`,
    };
  });
}

export async function acceptRxAction(rx: RxRef): Promise<Result> {
  return withRxEditor("edit", "status", async (session) => {
    const rxId = parseId(rx.rxId);
    if (!rxId) return fail(NOT_FOUND);
    const data = await markAccepted(session, rx.patientId, rxId, rx.updatedAt);
    return { ok: true, data, notice: "Marked as accepted by the pharmacy." };
  });
}

export async function endRxAction(
  rx: RxRef,
  status: "CANCELLED" | "DISCONTINUED",
  reason: string,
  stopMedication: boolean,
): Promise<Result> {
  return withRxEditor("edit", "status", async (session, timeZone) => {
    const rxId = parseId(rx.rxId);
    if (!rxId) return fail(NOT_FOUND);
    if (status !== "CANCELLED" && status !== "DISCONTINUED") return fail("Choose cancel or discontinue.");
    const parsed = parseCancelReason(reason);
    if (!parsed.ok) return fail(parsed.errors.reason);
    const end = { status, reason: parsed.input, stopMedication: stopMedication === true };
    const data = await endPrescription(session, rx.patientId, rxId, rx.updatedAt, end, timeZone);
    const { prescription, safety } = data;
    const stillActive = safety.medications.some(({ id }) => id === prescription.medication?.id);
    return {
      ok: true,
      data,
      notice: `${prescription.rxNumber} ${status === "CANCELLED" ? "cancelled" : "discontinued"}. The medication is ${stillActive ? "still current" : "no longer active"} on the Clinical Profile.`,
    };
  });
}
