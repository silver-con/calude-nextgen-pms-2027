// A stand-in for a clearinghouse. It contacts nobody: it makes up a realistic
// EDI 271 answer from the policy on file. The same policy, visit and day always
// give the same answer, so the server can repeat a check instead of trusting
// what the browser sends back. It runs only with the development sign-in.
import type { CoverageType, VisitType } from "@/app/generated/prisma/enums";
import type { CopayKind, EligibilityResponse } from "./payment-format";

export type SandboxPolicy = {
  id: string;
  coverageType: CoverageType;
  payerName: string;
  planName: string | null;
  memberId: string | null;
  /** YYYY-MM-DD */
  effectiveDate: string | null;
  terminationDate: string | null;
  updatedAt: string;
};

/** FNV-1a: a small, stable hash. Not for anything secret. */
function hash(text: string): number {
  let value = 0x811c9dc5;
  for (const char of text) value = Math.imul(value ^ char.codePointAt(0)!, 0x01000193) >>> 0;
  return value;
}

type Benefits = { copays: Partial<Record<CopayKind, number>>; deductibles: number[]; coinsurance: number[] };
const NOTHING_DUE: Benefits = { copays: { PCP: 0, SPECIALIST: 0 }, deductibles: [0], coinsurance: [0] };
const BENEFITS: Record<Exclude<CoverageType, "SELF_PAY">, Benefits> = {
  COMMERCIAL: {
    copays: { PCP: 20_00, SPECIALIST: 30_00 },
    deductibles: [1000_00, 1500_00, 2500_00, 3000_00],
    coinsurance: [10, 20, 30],
  },
  MEDICARE: { copays: { PREVENTIVE: 0, PCP: 20_00, SPECIALIST: 30_00 }, deductibles: [250_00], coinsurance: [20] },
  MEDICAID: { copays: { PCP: 0, SPECIALIST: 3_00 }, deductibles: [0], coinsurance: [0] },
  WORKERS_COMP: NOTHING_DUE,
  AUTO_NO_FAULT: NOTHING_DUE,
};

/** Provider specialties aren't stored, so this is only the first choice on screen. */
function suggestCopay(coverageType: CoverageType, visitType: VisitType): CopayKind {
  if (coverageType === "MEDICARE" && visitType === "ANNUAL_PHYSICAL") return "PREVENTIVE";
  return visitType === "NEW_PATIENT" || visitType === "URGENT_CARE" ? "SPECIALIST" : "PCP";
}

/** Null for a self-pay "policy": there is no payer to ask. */
export function runSandboxCheck(
  policy: SandboxPolicy,
  visit: { id: string; visitType: VisitType; date: string },
  today: string,
): EligibilityResponse | null {
  if (policy.coverageType === "SELF_PAY") return null;
  const { copays, deductibles, coinsurance } = BENEFITS[policy.coverageType];
  const seed = hash(`${policy.payerName}|${policy.memberId ?? ""}`);
  const deductibleCents = deductibles[seed % deductibles.length];
  const met = (seed >>> 8) % 101;
  // Coverage counts on the day of the visit. Both dates are covered days.
  const isCovered =
    (!policy.effectiveDate || policy.effectiveDate <= visit.date) &&
    (!policy.terminationDate || policy.terminationDate >= visit.date);
  const trace = hash([policy.id, policy.updatedAt, visit.id, visit.visitType, visit.date, today].join("|"));
  return {
    simulated: true,
    transaction: "EDI 270/271",
    traceNumber: `EDI-271-${100_000 + (trace % 900_000)}`,
    checkedOn: today,
    serviceDate: visit.date,
    policyId: policy.id,
    coverageStatus: isCovered ? "ACTIVE" : "INACTIVE",
    payerName: policy.payerName,
    planName: policy.planName,
    memberIdLast4: policy.memberId?.slice(-4) ?? null,
    effectiveDate: policy.effectiveDate,
    terminationDate: policy.terminationDate,
    networkStatus: "IN_NETWORK",
    copays: (Object.entries(copays) as [CopayKind, number][]).map(([kind, amountCents]) => ({ kind, amountCents })),
    suggestedCopay: suggestCopay(policy.coverageType, visit.visitType),
    deductibleCents,
    deductibleMetCents: Math.round((deductibleCents * met) / 100_00) * 100,
    coinsurancePercent: coinsurance[(seed >>> 16) % coinsurance.length],
  };
}
