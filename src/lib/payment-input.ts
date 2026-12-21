// Checks front-desk payment input before it reaches the database.
import type { EligibilityStatus } from "@/app/generated/prisma/enums";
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

export type CheckInInput = {
  eligibility: EligibilityStatus;
  /** Today's copay, or a self-pay patient's deposit. 0 when nothing was collected. */
  copayCents: number;
  balance: { claimId: string; amountCents: number } | null;
  /** Null when nothing was collected. */
  paymentMethod: DeskMethod | null;
  externalReference: string | null;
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

function checkReference(formData: FormData, errors: ClinicalErrors): string | null {
  const reference = line(formData.get("reference"));
  if (reference && reference.length > 100) errors.reference = "Reference must be 100 characters or fewer.";
  else if (reference && hasCardNumber(reference)) {
    errors.reference = "This looks like a card number. Enter the receipt number instead.";
  }
  return reference;
}

function checkEligibility(formData: FormData, errors: ClinicalErrors): EligibilityStatus {
  const value = formData.get("eligibility");
  if (value === "VERIFIED" || value === "SELF_PAY") return value;
  errors.eligibility = "Confirm that eligibility was checked, or choose Self-Pay.";
  return "SELF_PAY";
}

/** An amount that may be $0. An empty box is refused, so nothing is skipped by accident. */
function checkAmountOrZero(name: string, formData: FormData, errors: ClinicalErrors): number {
  const cents = parseCents(formData.get(name));
  if (cents === null) errors[name] = "Enter an amount, or 0 if nothing was collected.";
  else if (cents > MAX_PAYMENT_CENTS) errors[name] = `Enter ${formatCents(MAX_PAYMENT_CENTS)} or less.`;
  return cents ?? 0;
}

export function parseCheckIn(formData: FormData): Parsed<CheckInInput> {
  const errors: ClinicalErrors = {};
  const eligibility = checkEligibility(formData, errors);
  const copayCents = checkAmountOrZero("copay", formData, errors);
  // The balance box is there only when the patient owes something.
  const balanceCents = formData.has("balance") ? checkAmountOrZero("balance", formData, errors) : 0;
  const claimId = asUuid(formData.get("claimId"));
  if (balanceCents > 0 && !claimId) errors.claimId = "Choose the claim this pays.";
  const collected = copayCents + balanceCents > 0;
  const paymentMethod = DESK_METHODS.find((value) => value === formData.get("paymentMethod")) ?? null;
  if (collected && !paymentMethod) errors.paymentMethod = "Choose how the patient paid.";
  const externalReference = checkReference(formData, errors);
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    input: {
      eligibility,
      copayCents,
      balance: balanceCents > 0 && claimId ? { claimId, amountCents: balanceCents } : null,
      paymentMethod: collected ? paymentMethod : null,
      externalReference: collected ? externalReference : null,
    },
  };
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
  const externalReference = checkReference(formData, errors);
  const claimId = paymentType === "PREVIOUS_BALANCE" ? asUuid(formData.get("claimId")) : null;
  if (paymentType === "PREVIOUS_BALANCE" && !claimId) errors.claimId = "Choose the claim this pays.";
  if (!requestId || !paymentType || !paymentMethod || Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, input: { requestId, paymentType, paymentMethod, amountCents, externalReference, claimId } };
}

/** What the patient owes before a telehealth visit. 0 means nothing is due. */
export function parseEligibility(formData: FormData): Parsed<{ eligibility: EligibilityStatus; amountCents: number }> {
  const errors: ClinicalErrors = {};
  const eligibility = checkEligibility(formData, errors);
  const due = formData.get("due");
  if (due !== "amount" && due !== "nothing") errors.due = "Choose whether anything is due.";
  const amountCents = due === "amount" ? checkAmount(formData.get("amount"), errors) : 0;
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, input: { eligibility, amountCents } };
}
