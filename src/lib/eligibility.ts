// Checking a visit's insurance before the patient arrives: the simulated EDI
// 270/271 check, or what staff found out themselves. Every query is limited to
// one organization. A save locks the visit and is stored in one transaction
// with its AuditLog UPDATE. Nothing is sent to a payer.
import "server-only";
import type { Appointment, Prisma } from "@/app/generated/prisma/client";
import type { EligibilityStatus } from "@/app/generated/prisma/enums";
import { canVerifyEligibility, mayVerify } from "./appointment-format";
import { applyChange, changeVisit, checkCurrent, visitTimeZone } from "./appointments";
import { recordAuditLog } from "./audit";
import { isDevAuthBypassEnabled, type Session } from "./auth";
import { ClinicalInputError } from "./clinical";
import { localDateTimeIn } from "./clinical-input";
import { runSandboxCheck } from "./eligibility-sandbox";
import { toIsoDate, todayIn } from "./patient-format";
import type { EligibilityInfo, EligibilityResponse, PolicyInfo } from "./payment-format";
import type { EligibilityInput } from "./payment-input";
import { createPaymentLink } from "./payment-links";

type Tx = Prisma.TransactionClient;

/** Made-up answers must never mark a real patient as covered. */
export const canUseSandbox = isDevAuthBypassEnabled;

const loadPolicies = (tx: Tx, organizationId: string, patientId: string) =>
  tx.patientInsurance.findMany({
    where: { organizationId, patientId, isActive: true, deletedAt: null, priority: { in: ["PRIMARY", "SECONDARY"] } },
    orderBy: { priority: "asc" },
  });

/** The patient's active policies. Recorded as a VIEW. */
export async function viewPolicies(tx: Tx, session: Session, patientId: string, date: string): Promise<PolicyInfo[]> {
  await recordAuditLog({ action: "VIEW", resourceType: "PatientInsurance", resourceId: patientId }, { db: tx, session });
  const policies = await loadPolicies(tx, session.organizationId, patientId);
  return policies.map(({ id, priority, coverageType, payerName, planName, memberId, terminationDate }) => {
    const end = terminationDate && toIsoDate(terminationDate);
    return { id, priority, coverageType, payerName, planName, memberId, endedOn: end && end < date ? end : null };
  });
}

/** "Verified" needs a policy to verify. */
export async function requireCoverage(tx: Tx, organizationId: string, patientId: string, status: EligibilityStatus) {
  if (status !== "VERIFIED") return;
  const policies = await loadPolicies(tx, organizationId, patientId);
  if (!policies.some(({ coverageType }) => coverageType !== "SELF_PAY")) {
    throw new ClinicalInputError(
      "No active insurance is on file. Choose Self-Pay, or add the policy to the patient's chart first.",
      "eligibility",
    );
  }
}

/** Opens a visit for a check. Closed and checked-in visits are refused. */
const withVisit = <T>(
  session: Session,
  id: string,
  work: (tx: Tx, visit: Appointment, isTelehealth: boolean) => Promise<T>,
) =>
  changeVisit(session, id, mayVerify, (tx, visit, isTelehealth, access) => {
    if (!mayVerify(access, isTelehealth)) {
      throw new ClinicalInputError("You can check eligibility only for telehealth visits.");
    }
    if (!canVerifyEligibility(visit.status, isTelehealth)) {
      throw new ClinicalInputError(
        visit.status === "AWAITING_PAYMENT"
          ? "Withdraw the payment link before checking eligibility again."
          : "Eligibility can be checked only before the visit is checked in or confirmed.",
      );
    }
    return work(tx, visit, isTelehealth);
  });

/** What the drawer shows when it opens. */
export async function getEligibilityInfo(session: Session, id: string): Promise<EligibilityInfo> {
  return withVisit(session, id, async (tx, visit) => {
    const timeZone = await visitTimeZone(tx, visit);
    return {
      policies: await viewPolicies(tx, session, visit.patientId, localDateTimeIn(timeZone, visit.startTime).slice(0, 10)),
      canUseSandbox: canUseSandbox(),
      notes: visit.eligibilityNotes,
    };
  });
}

async function simulate(tx: Tx, visit: Appointment): Promise<EligibilityResponse> {
  if (!canUseSandbox()) throw new ClinicalInputError("The clearinghouse sandbox works only in development. Verify manually.");
  const timeZone = await visitTimeZone(tx, visit);
  // The database allows one active primary policy, and it sorts first.
  const primary = (await loadPolicies(tx, visit.organizationId, visit.patientId)).find(({ coverageType }) => coverageType !== "SELF_PAY");
  const answer =
    primary &&
    runSandboxCheck(
      {
        id: primary.id,
        coverageType: primary.coverageType,
        payerName: primary.payerName,
        planName: primary.planName,
        memberId: primary.memberId,
        effectiveDate: primary.effectiveDate && toIsoDate(primary.effectiveDate),
        terminationDate: primary.terminationDate && toIsoDate(primary.terminationDate),
        updatedAt: primary.updatedAt.toISOString(),
      },
      { id: visit.id, visitType: visit.visitType, date: localDateTimeIn(timeZone, visit.startTime).slice(0, 10) },
      todayIn(timeZone),
    );
  if (!answer) throw new ClinicalInputError("No active insurance is on file, so there is nothing to check. Use Manual Verification.");
  return answer;
}

/** Runs the simulated check. Saves nothing: staff apply the answer, or not. */
export const checkWithSandbox = (session: Session, id: string) => withVisit(session, id, simulate);

/**
 * Saves the check with who did it and when. An in-clinic visit keeps its
 * status. A telehealth visit moves on: nothing due confirms it, otherwise a
 * payment link is made and it waits for the payment. Returns whether it was
 * telehealth.
 */
export async function saveEligibility(
  session: Session,
  id: string,
  expectedUpdatedAt: string,
  { eligibility, copayCents, notes, traceNumber }: EligibilityInput,
): Promise<{ isTelehealth: boolean }> {
  return withVisit(session, id, async (tx, visit, isTelehealth) => {
    checkCurrent(visit, expectedUpdatedAt);
    await requireCoverage(tx, session.organizationId, visit.patientId, eligibility);
    let payload: EligibilityResponse | null = null;
    if (traceNumber) {
      // Run again here, so the saved answer never comes from the browser.
      payload = await simulate(tx, visit);
      if (payload.traceNumber !== traceNumber) {
        throw new ClinicalInputError("The insurance or the visit changed after this check. Run it again.");
      }
      if (payload.coverageStatus !== "ACTIVE") {
        throw new ClinicalInputError("This coverage is not active, so it can't be marked verified. Use Manual Verification.");
      }
    }
    const checked = {
      eligibilityStatus: eligibility,
      eligibilityCheckedAt: new Date(),
      eligibilityCheckedByUserId: session.userId,
      expectedCopayCents: copayCents,
      eligibilityNotes: notes,
      eligibilityPayload: payload,
    };
    if (!isTelehealth) {
      await applyChange(tx, session, visit, checked);
    } else if (copayCents === 0) {
      await applyChange(tx, session, visit, { ...checked, status: "CONFIRMED" });
    } else {
      if (visit.startTime <= new Date()) {
        throw new ClinicalInputError(
          "This visit's start time has passed, so a payment link would already be expired. Reschedule it first.",
        );
      }
      await createPaymentLink(tx, session, visit, copayCents);
      await applyChange(tx, session, visit, { ...checked, status: "AWAITING_PAYMENT" });
    }
    return { isTelehealth };
  });
}
