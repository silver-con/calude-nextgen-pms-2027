// Front-desk payments and the telehealth pre-visit flow. Every query is limited
// to one organization, and every change is saved in one transaction with its
// AuditLog rows. The appointment is always locked first, so staff and the
// payment webhook take turns. This only records money: it never charges a card.
import "server-only";
import { randomUUID } from "node:crypto";
import type { Appointment, Prisma } from "@/app/generated/prisma/client";
import type { EligibilityStatus } from "@/app/generated/prisma/enums";
import { canCheckIn, canCollectFor, canVerifyEligibility, type ScheduleAccess } from "./appointment-format";
import {
  applyChange,
  checkCurrent,
  errorText,
  isTelehealthVisit,
  lockAppointment,
  NO_ELIGIBILITY,
  requireScheduleAccess,
} from "./appointments";
import { recordAuditLog, recordSystemAuditLog } from "./audit";
import type { Session } from "./auth";
import { postFrontDeskPayment } from "./billing";
import { formatCents } from "./billing-format";
import { audit, ClinicalInputError } from "./clinical";
import { todayIn } from "./patient-format";
import { getOrganizationTimezone } from "./patients";
import type { CheckInInfo, OpenBalance } from "./payment-format";
import type { CheckInInput, CollectInput } from "./payment-input";
import { createPaymentLink, withdrawPaymentLinks } from "./payment-links";
import type { PaymentSucceeded } from "./payment-webhook";
import { prisma } from "./prisma";

const RESOURCE = "FrontDeskPayment";
const WEBHOOK_ROLE = "Payment Webhook";

type Tx = Prisma.TransactionClient;

/** Locks the visit for a save by staff who pass `allowed`. */
function changeVisit<T>(
  session: Session,
  id: string,
  allowed: (access: ScheduleAccess) => boolean,
  work: (tx: Tx, visit: Awaited<ReturnType<typeof lockAppointment>>, isTelehealth: boolean) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await requireScheduleAccess(tx, session, allowed);
    const visit = await lockAppointment(tx, session, id);
    return work(tx, visit, await isTelehealthVisit(tx, session.organizationId, visit));
  });
}

// ─── In-clinic payments ─────────────────────────────────────

const owedByPatient = (organizationId: string, patientId: string) =>
  ({
    organizationId,
    patientId,
    status: "PATIENT_BALANCE",
    balanceDueCents: { gt: 0 },
    deletedAt: null,
  }) satisfies Prisma.SuperbillWhereInput;

/** The patient's earlier claims with a balance they owe, oldest first. Recorded as a VIEW. */
async function loadBalances(tx: Tx, session: Session, patientId: string): Promise<OpenBalance[]> {
  await recordAuditLog({ action: "VIEW", resourceType: "PatientBalance", resourceId: patientId }, { db: tx, session });
  const claims = await tx.superbill.findMany({
    where: owedByPatient(session.organizationId, patientId),
    orderBy: [{ encounter: { encounterDate: "asc" } }, { id: "asc" }],
    select: { id: true, claimNumber: true, balanceDueCents: true, encounter: { select: { encounterDate: true } } },
  });
  return claims.map((claim) => ({
    claimId: claim.id,
    claimNumber: claim.claimNumber,
    visitDate: claim.encounter.encounterDate.toISOString(),
    balanceDueCents: claim.balanceDueCents,
  }));
}

export async function getOpenBalances(session: Session, appointmentId: string): Promise<OpenBalance[]> {
  return changeVisit(
    session,
    appointmentId,
    ({ canCollect }) => canCollect,
    (tx, { patientId }) => loadBalances(tx, session, patientId),
  );
}

type DeskPayment = Pick<CollectInput, "claimId" | "amountCents" | "paymentType" | "paymentMethod" | "externalReference">;

/**
 * Saves money taken at the desk. A previous-balance payment goes straight to
 * the chosen claim. Any other payment waits for this visit's claim, unless it
 * has already been made. The caller holds the visit's lock.
 */
async function recordPayment(tx: Tx, session: Session, visit: Appointment, payment: DeskPayment, id: string = randomUUID()) {
  const { organizationId, userId } = session;
  const { patientId, encounterId } = visit;
  const { claimId, amountCents, paymentType, paymentMethod, externalReference } = payment;
  let superbillId: string | null = null;
  if (claimId) {
    await tx.$queryRaw`
      SELECT "id" FROM "Superbill"
      WHERE "organizationId" = ${organizationId}::uuid AND "id" = ${claimId}::uuid
      FOR UPDATE`;
    const claim = await tx.superbill.findFirst({
      where: { ...owedByPatient(organizationId, patientId), id: claimId },
      select: { id: true, balanceDueCents: true },
    });
    if (!claim) throw new ClinicalInputError("This claim no longer has a patient balance.", "claimId");
    if (amountCents > claim.balanceDueCents) {
      throw new ClinicalInputError(`Only ${formatCents(claim.balanceDueCents)} is due on this claim.`, "amount");
    }
    superbillId = claim.id;
  } else if (encounterId) {
    // Generating a claim locks the note too, so one of the two always sees the other.
    await tx.$queryRaw`
      SELECT "id" FROM "Encounter"
      WHERE "organizationId" = ${organizationId}::uuid AND "id" = ${encounterId}::uuid
      FOR SHARE`;
    const claim = await tx.superbill.findFirst({
      where: { organizationId, encounterId, deletedAt: null, status: { not: "VOID" } },
      select: { id: true },
    });
    superbillId = claim?.id ?? null;
  }

  const data = {
    patientId,
    appointmentId: visit.id,
    paymentType,
    paymentMethod,
    amountCents,
    externalReference,
    status: "PAID",
  } as const;
  const paidAt = new Date();
  await tx.frontDeskPayment.create({ data: { ...data, id, organizationId, paidAt, recordedByUserId: userId } });
  await audit(tx, session, "CREATE", RESOURCE, id, { before: null, after: { ...data, paidAt: paidAt.toISOString() } });
  if (superbillId) await postFrontDeskPayment(tx, session, superbillId, id);
}

/** Records money the front desk has taken for a visit. */
export async function collectPayment(session: Session, appointmentId: string, input: CollectInput) {
  const { requestId, ...payment } = input;
  await changeVisit(
    session,
    appointmentId,
    ({ canCollect }) => canCollect,
    async (tx, visit, isTelehealth) => {
      // A repeated click: the first one already saved this payment.
      const repeated = { organizationId: session.organizationId, id: requestId, appointmentId };
      if ((await tx.frontDeskPayment.count({ where: repeated })) > 0) return;
      if (!canCollectFor(visit.status, isTelehealth)) {
        throw new ClinicalInputError(
          isTelehealth ? "Telehealth visits are paid by payment link." : "This visit is closed, so no payment can be added.",
        );
      }
      await recordPayment(tx, session, visit, payment, requestId);
    },
  );
}

// ─── Financial clearance ────────────────────────────────────

const activePolicies = (organizationId: string, patientId: string) =>
  ({
    organizationId,
    patientId,
    isActive: true,
    deletedAt: null,
    priority: { in: ["PRIMARY", "SECONDARY"] },
  }) satisfies Prisma.PatientInsuranceWhereInput;

/** Records who checked coverage and when. "Verified" needs a policy to verify. */
async function clearance(tx: Tx, session: Session, patientId: string, eligibilityStatus: EligibilityStatus) {
  const { organizationId, userId } = session;
  if (eligibilityStatus === "VERIFIED") {
    const insured = await tx.patientInsurance.count({
      where: { ...activePolicies(organizationId, patientId), coverageType: { not: "SELF_PAY" } },
    });
    if (insured === 0) {
      throw new ClinicalInputError(
        "No active insurance is on file. Choose Self-Pay, or add the policy to the patient's chart first.",
        "eligibility",
      );
    }
  }
  return { eligibilityStatus, eligibilityCheckedAt: new Date(), eligibilityCheckedByUserId: userId };
}

/** The patient's active insurance and unpaid balances for the check-in form. Both are recorded as a VIEW. */
export async function getCheckInInfo(session: Session, id: string): Promise<CheckInInfo> {
  const { organizationId } = session;
  const today = todayIn(await getOrganizationTimezone(organizationId));
  return changeVisit(
    session,
    id,
    (access) => access.canCheckIn,
    async (tx, { patientId }) => {
      await recordAuditLog({ action: "VIEW", resourceType: "PatientInsurance", resourceId: patientId }, { db: tx, session });
      const policies = await tx.patientInsurance.findMany({
        where: activePolicies(organizationId, patientId),
        orderBy: { priority: "asc" },
        select: {
          id: true,
          priority: true,
          coverageType: true,
          payerName: true,
          planName: true,
          memberId: true,
          terminationDate: true,
        },
      });
      return {
        policies: policies.map(({ terminationDate, ...policy }) => {
          const end = terminationDate?.toISOString().slice(0, 10) ?? null;
          return { ...policy, endedOn: end && end < today ? end : null };
        }),
        balances: await loadBalances(tx, session, patientId),
      };
    },
  );
}

/** The only way into Checked In for an in-clinic visit: coverage, any payments and the status are saved together. */
export async function checkInVisit(session: Session, id: string, expectedUpdatedAt: string, input: CheckInInput) {
  const { eligibility, copayCents, balance, paymentMethod, externalReference } = input;
  await changeVisit(
    session,
    id,
    (access) => access.canCheckIn,
    async (tx, visit, isTelehealth) => {
      checkCurrent(visit, expectedUpdatedAt);
      if (!canCheckIn(visit.status, isTelehealth)) {
        throw new ClinicalInputError("Only an in-clinic visit on standby can be checked in.");
      }
      const cleared = await clearance(tx, session, visit.patientId, eligibility);
      if (paymentMethod) {
        const shared = { paymentMethod, externalReference };
        if (balance) await recordPayment(tx, session, visit, { ...shared, ...balance, paymentType: "PREVIOUS_BALANCE" });
        if (copayCents > 0) {
          const paymentType = eligibility === "SELF_PAY" ? "SELF_PAY_DEPOSIT" : "COPAY";
          await recordPayment(tx, session, visit, { ...shared, claimId: null, amountCents: copayCents, paymentType });
        }
      }
      await applyChange(tx, session, visit, { ...cleared, status: "CHECKED_IN", checkedInAt: new Date() });
    },
  );
}

// ─── Telehealth pre-visit ───────────────────────────────────

/** Nothing due confirms the visit. Otherwise a payment link is made and the visit waits for it. */
export async function verifyEligibility(
  session: Session,
  id: string,
  expectedUpdatedAt: string,
  { eligibility, amountCents }: { eligibility: EligibilityStatus; amountCents: number },
) {
  await changeVisit(
    session,
    id,
    ({ canRoom }) => canRoom,
    async (tx, visit, isTelehealth) => {
      checkCurrent(visit, expectedUpdatedAt);
      if (!canVerifyEligibility(visit.status, isTelehealth)) {
        throw new ClinicalInputError("Only a telehealth visit waiting for eligibility can be verified.");
      }
      const cleared = await clearance(tx, session, visit.patientId, eligibility);
      if (amountCents === 0) {
        await applyChange(tx, session, visit, { ...cleared, status: "CONFIRMED" });
        return;
      }
      if (visit.startTime <= new Date()) {
        throw new ClinicalInputError("This visit's start time has passed, so a payment link would already be expired. Reschedule it first.");
      }
      await createPaymentLink(tx, session, visit, amountCents);
      await applyChange(tx, session, visit, { ...cleared, status: "AWAITING_PAYMENT" });
    },
  );
}

/** The visit goes back to Pending Eligibility, so a new amount can be set. */
export async function withdrawLink(session: Session, id: string, expectedUpdatedAt: string) {
  await changeVisit(
    session,
    id,
    ({ canShareLinks }) => canShareLinks,
    async (tx, visit) => {
      checkCurrent(visit, expectedUpdatedAt);
      const count = await withdrawPaymentLinks(tx, session, id);
      if (count === 0 && visit.status !== "AWAITING_PAYMENT") {
        throw new ClinicalInputError("This visit has no unpaid payment link.");
      }
      if (visit.status === "AWAITING_PAYMENT") {
        await applyChange(tx, session, visit, { ...NO_ELIGIBILITY, status: "PENDING_ELIGIBILITY" });
      }
    },
  );
}

/** Development only: the message a payment provider would send for the visit's link. */
export async function getSimulatedPayment(session: Session, id: string): Promise<PaymentSucceeded> {
  return changeVisit(
    session,
    id,
    ({ canSimulatePayment }) => canSimulatePayment,
    async (tx) => {
      const link = await tx.frontDeskPayment.findFirst({
        where: {
          organizationId: session.organizationId,
          appointmentId: id,
          paymentMethod: "ONLINE_PAYMENT_LINK",
          status: "PENDING_LINK",
          deletedAt: null,
        },
        select: { id: true, paymentLinkToken: true, amountCents: true },
      });
      if (!link?.paymentLinkToken) throw new ClinicalInputError("This visit has no unpaid payment link.");
      return { token: link.paymentLinkToken, amountCents: link.amountCents, reference: `SIMULATED-${link.id}` };
    },
  );
}

// ─── Webhook ────────────────────────────────────────────────

export type WebhookOutcome = "paid" | "already-paid" | "not-found" | "wrong-amount" | "conflict";

/**
 * Marks a link's payment as paid and confirms the visit that was waiting for
 * it. The token is the only thing a provider knows, so it is looked up across
 * clinics; everything after that is limited to the payment's own organization.
 * An expired link is still accepted: the patient's money has already moved.
 */
export async function confirmLinkPayment({ token, amountCents, reference }: PaymentSucceeded): Promise<WebhookOutcome> {
  const found = await prisma.frontDeskPayment.findUnique({
    where: { paymentLinkToken: token },
    select: { id: true, organizationId: true, appointmentId: true },
  });
  if (!found) return "not-found";
  const { id, organizationId, appointmentId } = found;

  try {
    return await prisma.$transaction(async (tx) => {
      const record = (resourceType: string, resourceId: string, before: Record<string, string | null>, after: typeof before) =>
        recordSystemAuditLog(
          { action: "UPDATE", resourceType, resourceId, changes: { before, after } },
          { db: tx, organizationId, actorRole: WEBHOOK_ROLE },
        );
      // The same order as staff saves: the visit first, then the payment.
      if (appointmentId) {
        await tx.$queryRaw`
          SELECT "id" FROM "Appointment"
          WHERE "organizationId" = ${organizationId}::uuid AND "id" = ${appointmentId}::uuid
          FOR UPDATE`;
      }
      await tx.$queryRaw`
        SELECT "id" FROM "FrontDeskPayment"
        WHERE "organizationId" = ${organizationId}::uuid AND "id" = ${id}::uuid
        FOR UPDATE`;
      const payment = await tx.frontDeskPayment.findFirstOrThrow({ where: { organizationId, id } });
      if (payment.amountCents !== amountCents) return "wrong-amount";
      if (payment.paidAt) return payment.externalReference === reference ? "already-paid" : "conflict";
      if (payment.deletedAt) return "conflict";

      const paidAt = new Date();
      await tx.frontDeskPayment.update({
        where: { organizationId_id: { organizationId, id } },
        data: { status: "PAID", paidAt, externalReference: reference },
      });
      await record(
        RESOURCE,
        id,
        { status: payment.status, paidAt: null, externalReference: payment.externalReference },
        { status: "PAID", paidAt: paidAt.toISOString(), externalReference: reference },
      );

      const visit = appointmentId
        ? await tx.appointment.findFirst({ where: { organizationId, id: appointmentId, deletedAt: null } })
        : null;
      if (visit?.status === "AWAITING_PAYMENT") {
        await tx.appointment.update({
          where: { organizationId_id: { organizationId, id: visit.id } },
          data: { status: "CONFIRMED" },
        });
        await record("Appointment", visit.id, { status: visit.status }, { status: "CONFIRMED" });
      }
      return "paid";
    });
  } catch (error) {
    // The same provider reference was already used for another payment.
    if (errorText(error).includes("P2002")) return "conflict";
    throw error;
  }
}
