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
export type OpenBalance = { claimId: string; claimNumber: string; visitDate: string; balanceDueCents: number };

/** What the front desk needs to clear a patient. Dates are YYYY-MM-DD. */
export type CheckInInfo = {
  policies: {
    id: string;
    priority: InsurancePriority;
    coverageType: CoverageType;
    payerName: string;
    planName: string | null;
    memberId: string | null;
    /** Set when the policy is no longer in effect today. */
    endedOn: string | null;
  }[];
  balances: OpenBalance[];
};

export const paymentPath = (token: string) => `/pay/${token}`;
