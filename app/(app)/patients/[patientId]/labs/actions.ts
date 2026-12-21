"use server";

// Lab order saves. Permissions are checked here and again inside each
// transaction. Actions return the fresh order instead of re-rendering the
// page, so a save never records an extra VIEW.
import { ForbiddenError, getCurrentSession, getEffectivePermissions, type Session } from "@/src/lib/auth";
import { ClinicalInputError } from "@/src/lib/clinical";
import type { ActionResult, ClinicalErrors } from "@/src/lib/clinical-format";
import type { CorrectionPayload, LabOrderItem, OrderPayload, ResultsPayload } from "@/src/lib/lab-format";
import {
  parseCancelReason,
  parseCodes,
  parseCollectedAt,
  parseCorrection,
  parseId,
  parseOrder,
  parseResults,
  parseReviewNotes,
} from "@/src/lib/lab-input";
import {
  cancelLabOrder,
  correctResult,
  createLabOrder,
  getLabAccess,
  markCollected,
  markResultsFinal,
  recordResults,
  saveLabDraft,
  signOffOrder,
  updateTestCodes,
} from "@/src/lib/labs";
import { getOrganizationTimezone } from "@/src/lib/patients";

type Result = ActionResult<LabOrderItem>;

/** The order being changed, as the browser last saw it. */
export type OrderRef = { patientId: string; orderId: string; updatedAt: string };

const NO_EDIT = "You don't have permission to order labs or enter results.";
const NO_SIGN = "Only a prescribing provider can sign off lab results.";
const NOT_FOUND = "Lab order not found.";

const invalid = (errors: ClinicalErrors): Result => ({
  ok: false,
  errors: { form: "Please fix the highlighted fields.", ...errors },
});

async function withLabEditor(
  need: "edit" | "sign",
  what: string,
  run: (session: Session, timeZone: string) => Promise<Result>,
): Promise<Result> {
  const fail = (form: string): Result => ({ ok: false, errors: { form } });
  const session = await getCurrentSession();
  if (!session) return fail("You are not signed in.");
  const access = getLabAccess(await getEffectivePermissions(session.userId, session.organizationId));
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

/** Creates an order, or saves the draft in `draft`. `place` also marks it Ordered. */
export async function saveOrderAction(
  patientId: string,
  draft: { orderId: string; updatedAt: string } | null,
  payload: OrderPayload,
  place: boolean,
): Promise<Result> {
  return withLabEditor("edit", "lab order", async (session) => {
    const parsed = parseOrder(payload);
    if (!parsed.ok) return invalid(parsed.errors);
    const orderId = draft && parseId(draft.orderId);
    if (draft && !orderId) return invalid({ form: NOT_FOUND });
    const data =
      draft && orderId
        ? await saveLabDraft(session, patientId, orderId, parsed.input, draft.updatedAt, place === true)
        : await createLabOrder(session, patientId, parsed.input, place === true);
    return { ok: true, data, notice: `${data.orderNumber} ${place === true ? "placed" : "saved as a draft"}.` };
  });
}

export async function markCollectedAction(order: OrderRef, collectedAt: string): Promise<Result> {
  return withLabEditor("edit", "collection time", async (session, timeZone) => {
    const orderId = parseId(order.orderId);
    if (!orderId) return invalid({ form: NOT_FOUND });
    const parsed = parseCollectedAt(collectedAt, timeZone);
    if (!parsed.ok) return invalid(parsed.errors);
    const data = await markCollected(session, order.patientId, orderId, order.updatedAt, parsed.input);
    return { ok: true, data, notice: "Specimen marked as collected." };
  });
}

export async function cancelOrderAction(order: OrderRef, reason: string): Promise<Result> {
  return withLabEditor("edit", "cancellation", async (session) => {
    const orderId = parseId(order.orderId);
    if (!orderId) return invalid({ form: NOT_FOUND });
    const parsed = parseCancelReason(reason);
    if (!parsed.ok) return invalid({ form: parsed.errors.reason });
    const data = await cancelLabOrder(session, order.patientId, orderId, order.updatedAt, parsed.input);
    return { ok: true, data, notice: `${data.orderNumber} cancelled.` };
  });
}

export async function updateCodesAction(order: OrderRef, testId: string, codes: string[]): Promise<Result> {
  return withLabEditor("edit", "ICD-10 codes", async (session) => {
    const orderId = parseId(order.orderId);
    const test = parseId(testId);
    if (!orderId || !test) return invalid({ form: NOT_FOUND });
    const parsed = parseCodes(codes);
    if (!parsed.ok) return invalid(parsed.errors);
    const data = await updateTestCodes(session, order.patientId, orderId, test, order.updatedAt, parsed.input);
    return { ok: true, data, notice: "ICD-10 codes saved." };
  });
}

export async function recordResultsAction(order: OrderRef, payload: ResultsPayload): Promise<Result> {
  return withLabEditor("edit", "results", async (session, timeZone) => {
    const orderId = parseId(order.orderId);
    if (!orderId) return invalid({ form: NOT_FOUND });
    const parsed = parseResults(payload, timeZone);
    if (!parsed.ok) return invalid(parsed.errors);
    const data = await recordResults(session, order.patientId, orderId, order.updatedAt, parsed.input);
    const count = parsed.input.rows.length;
    return { ok: true, data, notice: `${count} result${count === 1 ? "" : "s"} saved.` };
  });
}

export async function markFinalAction(order: OrderRef): Promise<Result> {
  return withLabEditor("edit", "status", async (session) => {
    const orderId = parseId(order.orderId);
    if (!orderId) return invalid({ form: NOT_FOUND });
    const data = await markResultsFinal(session, order.patientId, orderId, order.updatedAt);
    return { ok: true, data, notice: "Results marked as final." };
  });
}

export async function correctResultAction(
  order: OrderRef,
  resultId: string,
  payload: CorrectionPayload,
): Promise<Result> {
  return withLabEditor("edit", "correction", async (session, timeZone) => {
    const orderId = parseId(order.orderId);
    const result = parseId(resultId);
    if (!orderId || !result) return invalid({ form: NOT_FOUND });
    const parsed = parseCorrection(payload, timeZone);
    if (!parsed.ok) return invalid(parsed.errors);
    const data = await correctResult(session, order.patientId, orderId, result, order.updatedAt, parsed.input);
    return {
      ok: true,
      data,
      notice:
        data.status === "FINAL_RESULTS"
          ? "Correction saved. The order needs a provider's sign-off."
          : "Correction saved.",
    };
  });
}

export async function signOffAction(order: OrderRef, reviewNotes: string): Promise<Result> {
  return withLabEditor("sign", "sign-off", async (session) => {
    const orderId = parseId(order.orderId);
    if (!orderId) return invalid({ form: NOT_FOUND });
    const parsed = parseReviewNotes(reviewNotes);
    if (!parsed.ok) return invalid(parsed.errors);
    const data = await signOffOrder(session, order.patientId, orderId, order.updatedAt, parsed.input);
    return { ok: true, data, notice: "Results signed off and marked as reviewed." };
  });
}
