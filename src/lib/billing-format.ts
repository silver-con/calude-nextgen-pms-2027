// Billing types, labels, money display and the claim workflow rules. Shared by
// the server and the browser, so nothing here reads the database.
import type {
  BillingTransactionSource,
  BillingTransactionType,
  CoverageType,
  SuperbillStatus,
} from "@/app/generated/prisma/enums";

export const CLAIM_STATUS_LABELS: Record<SuperbillStatus, string> = {
  DRAFT: "Draft",
  READY_TO_SUBMIT: "Ready to submit",
  SUBMITTED: "Submitted",
  ACCEPTED: "Accepted",
  DENIED: "Denied",
  PARTIALLY_PAID: "Partially paid",
  PAID: "Paid",
  PATIENT_BALANCE: "Patient balance",
  VOID: "Void",
};

export const CLAIM_STATUS_CLASS: Record<SuperbillStatus, string> = {
  DRAFT: "bg-amber-100 text-amber-900",
  READY_TO_SUBMIT: "bg-sky-100 text-sky-900",
  SUBMITTED: "bg-blue-100 text-blue-900",
  ACCEPTED: "bg-indigo-100 text-indigo-900",
  DENIED: "bg-red-100 text-red-800",
  PARTIALLY_PAID: "bg-teal-100 text-teal-900",
  PAID: "bg-emerald-100 text-emerald-800",
  PATIENT_BALANCE: "bg-orange-100 text-orange-900",
  VOID: "bg-slate-200 text-slate-700",
};

export const PLACE_OF_SERVICE_LABELS: Record<string, string> = {
  "11": "11 – Office",
  "10": "10 – Telehealth, patient at home",
  "02": "02 – Telehealth, patient not at home",
};

export const SOURCE_LABELS: Record<BillingTransactionSource, string> = {
  INSURANCE_PRIMARY: "Primary insurance",
  INSURANCE_SECONDARY: "Secondary insurance",
  PATIENT: "Patient",
  ADJUSTMENT: "Clinic adjustment",
};

export const TRANSACTION_TYPE_LABELS: Record<BillingTransactionType, string> = {
  PAYMENT: "Payment",
  CONTRACTUAL_ADJUSTMENT: "Contractual adjustment",
  WRITEOFF: "Write-off",
  REFUND: "Refund",
};

/** Same pairs as the ledger's CHECK constraint. */
export const SOURCES_FOR_TYPE: Record<BillingTransactionType, BillingTransactionSource[]> = {
  PAYMENT: ["INSURANCE_PRIMARY", "INSURANCE_SECONDARY", "PATIENT"],
  CONTRACTUAL_ADJUSTMENT: ["INSURANCE_PRIMARY", "INSURANCE_SECONDARY", "ADJUSTMENT"],
  WRITEOFF: ["ADJUSTMENT"],
  REFUND: ["INSURANCE_PRIMARY", "INSURANCE_SECONDARY", "PATIENT"],
};

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

/** Cents as "$1,234.50". Negative amounts are "-$20.00". */
export const formatCents = (cents: number) => money.format(cents / 100);

/** Cents as "1234.50", for a form field. */
export const centsToInput = (cents: number) => (cents / 100).toFixed(2);

export function formatVisitDate(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone, month: "2-digit", day: "2-digit", year: "numeric" }).format(
    new Date(iso),
  );
}

// ─── Page data ──────────────────────────────────────────────

export type BillingAccess = { canView: boolean; canManage: boolean; canOpenChart: boolean };

export type ClaimTotals = {
  totalChargeCents: number;
  insurancePaidCents: number;
  /** Contractual adjustments and write-offs. */
  adjustmentCents: number;
  patientPaidCents: number;
  balanceDueCents: number;
};

export type ReadyVisit = {
  encounterId: string;
  visitDate: string;
  timeZone: string;
  patient: { id: string; mrn: string; name: string };
  provider: string;
  diagnoses: string[];
  procedures: string[];
  payer: string;
};

export type ClaimDiagnosis = { id: string; icd10Code: string; description: string; sequence: number };

export type ClaimLine = {
  id: string;
  sequence: number;
  cptCode: string;
  modifier: string | null;
  description: string;
  diagnosisPointers: string | null;
  units: number;
  unitChargeCents: number;
  lineTotalCents: number;
};

export type LedgerEntry = {
  id: string;
  transactionDate: string;
  source: BillingTransactionSource;
  type: BillingTransactionType;
  amountCents: number;
  referenceNumber: string | null;
  notes: string | null;
  recordedBy: string;
  createdAt: string;
  /** This row cancels an earlier one. */
  isReversal: boolean;
  /** A later row cancels this one. */
  isReversed: boolean;
};

export type ClaimPayer = {
  name: string;
  memberId: string | null;
  coverageType: CoverageType | null;
  /** The policy's dates do not include the visit date. */
  outsideCoverageDates: boolean;
};

export type ClaimDetail = ClaimTotals & {
  id: string;
  claimNumber: string;
  status: SuperbillStatus;
  visitDate: string;
  timeZone: string;
  patient: { id: string; mrn: string; name: string };
  provider: string;
  facility: string;
  placeOfServiceCode: string;
  isSelfPay: boolean;
  primary: ClaimPayer;
  secondary: ClaimPayer | null;
  submittedAt: string | null;
  denialReason: string | null;
  notes: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  diagnoses: ClaimDiagnosis[];
  lines: ClaimLine[];
  /** Oldest first. */
  transactions: LedgerEntry[];
};

/** What the draft editor sends. Fees are typed dollars; pointers are positions in `diagnoses`, from 1. */
export type ClaimDraftPayload = {
  placeOfServiceCode: string;
  notes: string;
  diagnoses: { id: string | null; icd10Code: string; description: string }[];
  lines: {
    id: string | null;
    cptCode: string;
    modifier: string;
    description: string;
    units: string;
    fee: string;
    pointers: number[];
  }[];
};

export type FeeItem = {
  id: string;
  cptCode: string;
  modifier: string | null;
  description: string;
  standardFeeCents: number;
  isActive: boolean;
  updatedAt: string;
};

// ─── Claim workflow ─────────────────────────────────────────

export const CLAIM_ACTIONS = ["ready", "draft", "submit", "accept", "deny", "bill-patient", "void"] as const;
export type ClaimAction = (typeof CLAIM_ACTIONS)[number];

type WorkflowState = ClaimTotals & { status: SuperbillStatus; isSelfPay: boolean };

export const isLedgerClear = (claim: ClaimTotals) =>
  claim.insurancePaidCents === 0 && claim.adjustmentCents === 0 && claim.patientPaidCents === 0;

/** Whether a workflow button applies to the claim right now. */
export function canTakeAction(claim: WorkflowState, action: ClaimAction): boolean {
  const { status, isSelfPay, balanceDueCents } = claim;
  switch (action) {
    case "ready":
      return status === "DRAFT";
    case "draft":
      return status === "READY_TO_SUBMIT";
    case "submit":
      return !isSelfPay && (status === "READY_TO_SUBMIT" || status === "DENIED");
    case "accept":
      return status === "SUBMITTED";
    case "deny":
      return status === "SUBMITTED" || status === "ACCEPTED";
    case "bill-patient":
      if (balanceDueCents <= 0) return false;
      return isSelfPay
        ? status === "READY_TO_SUBMIT"
        : status === "ACCEPTED" || status === "DENIED" || status === "PARTIALLY_PAID";
    case "void":
      return status !== "VOID" && isLedgerClear(claim);
  }
}

type Entry = { source: BillingTransactionSource; type: BillingTransactionType; amountCents: number; isReversal: boolean };

/** The claim's totals once an entry is added. The database trigger calculates the stored ones the same way. */
export function totalsAfter(claim: ClaimTotals, { source, type, amountCents, isReversal }: Entry): ClaimTotals {
  const signed = amountCents * (type === "REFUND" ? -1 : 1) * (isReversal ? -1 : 1);
  const next = { ...claim, balanceDueCents: claim.balanceDueCents - signed };
  if (type === "CONTRACTUAL_ADJUSTMENT" || type === "WRITEOFF") next.adjustmentCents += signed;
  else if (source === "PATIENT") next.patientPaidCents += signed;
  else next.insurancePaidCents += signed;
  return next;
}

/** The status a claim moves to when an entry leaves it with `totals`. */
export function statusAfterEntry(
  claim: { status: SuperbillStatus; isSelfPay: boolean; submittedAt: Date | null },
  totals: ClaimTotals,
  entry: Pick<Entry, "source" | "isReversal">,
): SuperbillStatus {
  const { status } = claim;
  if (status === "DRAFT" || status === "VOID") return status;
  // An insured claim still has to be submitted, whatever the patient has paid.
  if (status === "READY_TO_SUBMIT" && !claim.isSelfPay) return status;
  if (totals.balanceDueCents <= 0) return "PAID";

  const hasPayerActivity = totals.insurancePaidCents > 0 || totals.adjustmentCents > 0;
  if (status === "PAID") {
    if (!claim.submittedAt) return "PATIENT_BALANCE";
    return hasPayerActivity ? "PARTIALLY_PAID" : "ACCEPTED";
  }
  if (entry.isReversal) return status === "PARTIALLY_PAID" && !hasPayerActivity ? "ACCEPTED" : status;
  const fromInsurance = entry.source === "INSURANCE_PRIMARY" || entry.source === "INSURANCE_SECONDARY";
  if (fromInsurance && hasPayerActivity && (status === "SUBMITTED" || status === "ACCEPTED" || status === "DENIED")) {
    return "PARTIALLY_PAID";
  }
  return status;
}
