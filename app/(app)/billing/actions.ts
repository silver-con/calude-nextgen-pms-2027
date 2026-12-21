"use server";

// Billing saves. Permissions are checked here and again inside each
// transaction. Claim actions return the fresh claim instead of re-rendering the
// page, so a save never records an extra VIEW.
import { line } from "@/src/lib/appointment-input";
import { type Session, ForbiddenError, getCurrentSession, getEffectivePermissions } from "@/src/lib/auth";
import {
  changeClaimStatus,
  generateSuperbill,
  getBillingAccess,
  postTransaction,
  reverseTransaction,
  saveClaimDraft,
} from "@/src/lib/billing";
import {
  CLAIM_ACTIONS,
  type ClaimAction,
  type ClaimDetail,
  type ClaimDraftPayload,
  type FeeItem,
  formatCents,
} from "@/src/lib/billing-format";
import { parseClaimDraft, parseFeeUpdate, parseNewFee, parseTransaction } from "@/src/lib/billing-input";
import { ClinicalInputError } from "@/src/lib/clinical";
import type { ActionResult, ClinicalErrors } from "@/src/lib/clinical-format";
import { dateFromIso } from "@/src/lib/clinical-input";
import { addFee, updateFee } from "@/src/lib/fee-schedule";
import { todayIn } from "@/src/lib/patient-format";
import { getOrganizationTimezone } from "@/src/lib/patients";

const NO_MANAGE = "You don't have permission to change billing.";

const invalid = (errors: ClinicalErrors) =>
  ({ ok: false, errors: { form: "Please fix the highlighted fields.", ...errors } }) as const;

async function withManager<T>(run: (session: Session) => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  const fail = (form: string): ActionResult<T> => ({ ok: false, errors: { form } });
  const session = await getCurrentSession();
  if (!session) return fail("You are not signed in.");
  const permissions = await getEffectivePermissions(session.userId, session.organizationId);
  if (!getBillingAccess(permissions).canManage) return fail(NO_MANAGE);

  try {
    return await run(session);
  } catch (error) {
    if (error instanceof ClinicalInputError) {
      const errors: ClinicalErrors = { form: error.message };
      if (error.field !== "form") errors[error.field] = error.message;
      return { ok: false, errors };
    }
    if (error instanceof ForbiddenError) return fail(NO_MANAGE);
    console.error("Billing action failed:", error);
    return fail("Couldn't save the change. Please try again.");
  }
}

const clinicToday = async (session: Session) => todayIn(await getOrganizationTimezone(session.organizationId));

/** Returns the new claim's id. */
export async function generateSuperbillAction(encounterId: string): Promise<ActionResult<string>> {
  return withManager(async (session) => ({ ok: true, data: await generateSuperbill(session, encounterId) }));
}

export async function saveClaimDraftAction(
  id: string,
  expectedUpdatedAt: string,
  payload: ClaimDraftPayload,
): Promise<ActionResult<ClaimDetail>> {
  return withManager(async (session) => {
    const parsed = parseClaimDraft(payload);
    if (!parsed.ok) return invalid(parsed.errors);
    return { ok: true, data: await saveClaimDraft(session, id, expectedUpdatedAt, parsed.input), notice: "Draft saved." };
  });
}

export async function changeClaimStatusAction(
  id: string,
  expectedUpdatedAt: string,
  action: ClaimAction,
  reason = "",
): Promise<ActionResult<ClaimDetail>> {
  return withManager(async (session) => {
    if (!CLAIM_ACTIONS.includes(action)) return invalid({ form: "Unknown claim step." });
    const denialReason = line(reason);
    if (denialReason && denialReason.length > 500) {
      return invalid({ form: "Denial reason must be 500 characters or fewer." });
    }
    return { ok: true, data: await changeClaimStatus(session, id, expectedUpdatedAt, action, denialReason) };
  });
}

export async function postTransactionAction(
  id: string,
  expectedUpdatedAt: string,
  formData: FormData,
): Promise<ActionResult<ClaimDetail>> {
  return withManager(async (session) => {
    const parsed = parseTransaction(formData, await clinicToday(session));
    if (!parsed.ok) return invalid(parsed.errors);
    const claim = await postTransaction(session, id, expectedUpdatedAt, parsed.input);
    const credit = claim.balanceDueCents < 0 ? ` The claim now has a credit of ${formatCents(-claim.balanceDueCents)}.` : "";
    return { ok: true, data: claim, notice: `Entry posted.${credit}` };
  });
}

export async function reverseTransactionAction(
  id: string,
  expectedUpdatedAt: string,
  transactionId: string,
  reason: string,
): Promise<ActionResult<ClaimDetail>> {
  return withManager(async (session) => {
    const notes = line(reason);
    if (!notes) return invalid({ form: "Enter the reason for the reversal." });
    if (notes.length > 1000) return invalid({ form: "Reason must be 1000 characters or fewer." });
    const today = dateFromIso(await clinicToday(session));
    return {
      ok: true,
      data: await reverseTransaction(session, id, expectedUpdatedAt, transactionId, notes, today),
      notice: "Entry reversed.",
    };
  });
}

export async function addFeeAction(formData: FormData): Promise<ActionResult<FeeItem[]>> {
  return withManager(async (session) => {
    const parsed = parseNewFee(formData);
    if (!parsed.ok) return invalid(parsed.errors);
    return { ok: true, data: await addFee(session, parsed.input), notice: `Added ${parsed.input.cptCode}.` };
  });
}

export async function updateFeeAction(
  id: string,
  expectedUpdatedAt: string,
  formData: FormData,
): Promise<ActionResult<FeeItem[]>> {
  return withManager(async (session) => {
    const parsed = parseFeeUpdate(formData);
    if (!parsed.ok) return invalid(parsed.errors);
    return { ok: true, data: await updateFee(session, id, expectedUpdatedAt, parsed.input), notice: "Fee updated." };
  });
}
