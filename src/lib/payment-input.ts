// Checks front-desk payment input before it reaches the database.
import { asUuid, line } from "./appointment-input";
import { formatCents } from "./billing-format";
import { parseCents } from "./billing-input";
import type { ClinicalErrors } from "./clinical-format";
import type { Parsed } from "./clinical-input";
import { DESK_METHODS, DESK_TYPES, type DeskMethod, type DeskType } from "./payment-format";

/** Catches a slipped decimal point: no single visit payment is this large. */
const MAX_PAYMENT_CENTS = 10_000_00;

export type CollectInput = {
  /** Made by the browser for each form, so a repeated click records one payment. */
  requestId: string;
  paymentType: DeskType;
  paymentMethod: DeskMethod;
  amountCents: number;
  externalReference: string | null;
  /** The older claim a previous-balance payment goes to. */
  claimId: string | null;
};

function checkAmount(value: unknown, errors: ClinicalErrors): number {
  const cents = parseCents(value);
  if (cents === null || cents === 0) errors.amount = "Enter an amount such as 30.00.";
  else if (cents > MAX_PAYMENT_CENTS) errors.amount = `Enter ${formatCents(MAX_PAYMENT_CENTS)} or less.`;
  return cents ?? 0;
}

/** Any 13 to 19 digit number that passes the card check digit. Card numbers must never be stored. */
export function hasCardNumber(text: string): boolean {
  return (text.match(/\d(?:[ -]?\d){12,18}/g) ?? []).some((found) => {
    const sum = [...found.replace(/\D/g, "")].reverse().reduce((total, char, index) => {
      const digit = Number(char) * (index % 2 === 1 ? 2 : 1);
      return total + (digit > 9 ? digit - 9 : digit);
    }, 0);
    return sum % 10 === 0;
  });
}

export function parseCollect(formData: FormData): Parsed<CollectInput> {
  const errors: ClinicalErrors = {};
  const requestId = asUuid(formData.get("requestId"));
  if (!requestId) errors.form = "Close this form and open it again.";
  const paymentType = DESK_TYPES.find((value) => value === formData.get("paymentType"));
  if (!paymentType) errors.paymentType = "Choose what the payment is for.";
  const paymentMethod = DESK_METHODS.find((value) => value === formData.get("paymentMethod"));
  if (!paymentMethod) errors.paymentMethod = "Choose how the patient paid.";
  const amountCents = checkAmount(formData.get("amount"), errors);
  const externalReference = line(formData.get("reference"));
  if (externalReference && externalReference.length > 100) errors.reference = "Reference must be 100 characters or fewer.";
  else if (externalReference && hasCardNumber(externalReference)) {
    errors.reference = "This looks like a card number. Enter the receipt number instead.";
  }
  const claimId = paymentType === "PREVIOUS_BALANCE" ? asUuid(formData.get("claimId")) : null;
  if (paymentType === "PREVIOUS_BALANCE" && !claimId) errors.claimId = "Choose the claim this pays.";
  if (!requestId || !paymentType || !paymentMethod || Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, input: { requestId, paymentType, paymentMethod, amountCents, externalReference, claimId } };
}

/** What the patient owes before a telehealth visit. 0 means nothing is due. */
export function parseEligibility(formData: FormData): Parsed<{ amountCents: number }> {
  const errors: ClinicalErrors = {};
  const due = formData.get("due");
  if (due === "nothing") return { ok: true, input: { amountCents: 0 } };
  if (due !== "amount") return { ok: false, errors: { due: "Choose whether anything is due." } };
  const amountCents = checkAmount(formData.get("amount"), errors);
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, input: { amountCents } };
}
