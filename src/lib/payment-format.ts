// Front-desk payment labels and data shapes. Safe to import from client
// components: no database access here.
import type { CoverageType, FrontDeskPaymentMethod, FrontDeskPaymentType, InsurancePriority } from "@/app/generated/prisma/enums";

export const PAYMENT_TYPE_LABELS: Record<FrontDeskPaymentType, string> = {
  COPAY: "Copay",
  PREVIOUS_BALANCE: "Previous Balance",
  SELF_PAY_DEPOSIT: "Self-Pay Deposit",
  TELEHEALTH_ADVANCE: "Telehealth advance payment",
};

export const PAYMENT_METHOD_LABELS: Record<FrontDeskPaymentMethod, string> = {
  CARD: "Card",
  CASH: "Cash",
  CHECK: "Check",
  ONLINE_PAYMENT_LINK: "Payment link",
};

/** What the front desk can record. The others are created by the telehealth flow. */
export const DESK_TYPES = ["COPAY", "PREVIOUS_BALANCE", "SELF_PAY_DEPOSIT"] as const;
export const DESK_METHODS = ["CARD", "CASH", "CHECK"] as const;
export type DeskType = (typeof DESK_TYPES)[number];
export type DeskMethod = (typeof DESK_METHODS)[number];

/** An earlier claim the patient owes money on. */
export type OpenBalance = {
  claimId: string;
  claimNumber: string;
  visitDate: string;
  balanceDueCents: number;
  /** False while another payer may still pay part of it. The desk can't take money for it yet. */
  isCollectable: boolean;
};

export type PolicyInfo = {
  id: string;
  priority: InsurancePriority;
  coverageType: CoverageType;
  payerName: string;
  planName: string | null;
  memberId: string | null;
  /** YYYY-MM-DD, set when the policy ends before the visit. */
  endedOn: string | null;
};

/** What the front desk needs to clear a patient. */
export type CheckInInfo = { policies: PolicyInfo[]; balances: OpenBalance[] };

// ─── Eligibility ────────────────────────────────────────────

export type CopayKind = "PCP" | "SPECIALIST" | "PREVENTIVE";
export const COPAY_LABELS: Record<CopayKind, string> = {
  PCP: "Primary care",
  SPECIALIST: "Specialist",
  PREVENTIVE: "Preventive visit",
};

/** An EDI 271 benefit answer, saved as Appointment.eligibilityPayload. Dates are YYYY-MM-DD. */
export type EligibilityResponse = {
  /** Always true today: no clearinghouse is connected. */
  simulated: true;
  transaction: "EDI 270/271";
  traceNumber: string;
  checkedOn: string;
  serviceDate: string;
  policyId: string;
  coverageStatus: "ACTIVE" | "INACTIVE";
  payerName: string;
  planName: string | null;
  memberIdLast4: string | null;
  effectiveDate: string | null;
  terminationDate: string | null;
  networkStatus: "IN_NETWORK";
  copays: { kind: CopayKind; amountCents: number }[];
  suggestedCopay: CopayKind;
  deductibleCents: number;
  deductibleMetCents: number;
  coinsurancePercent: number;
};

export type EligibilityInfo = { policies: PolicyInfo[]; canUseSandbox: boolean; notes: string | null };

export const paymentPath = (token: string) => `/pay/${token}`;
