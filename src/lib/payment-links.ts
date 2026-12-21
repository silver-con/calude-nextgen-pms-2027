// Payment link records, shared by the schedule's own saves and the front-desk
// payment saves. Callers hold the appointment's lock.
import "server-only";
import { randomBytes } from "node:crypto";
import type { Appointment, Prisma } from "@/app/generated/prisma/client";
import type { Session } from "./auth";
import { audit } from "./clinical";

type Tx = Prisma.TransactionClient;
type Visit = Pick<Appointment, "id" | "patientId" | "startTime">;

const RESOURCE = "FrontDeskPayment";
const unpaid = {
  paymentMethod: "ONLINE_PAYMENT_LINK",
  status: { in: ["PENDING_LINK", "FAILED"] },
  deletedAt: null,
} satisfies Prisma.FrontDeskPaymentWhereInput;

/** Creates a link that works until the visit starts. The token is never written to the audit log. */
export async function createPaymentLink(tx: Tx, session: Session, visit: Visit, amountCents: number) {
  const { organizationId, userId } = session;
  const data = {
    patientId: visit.patientId,
    appointmentId: visit.id,
    paymentType: "TELEHEALTH_ADVANCE",
    paymentMethod: "ONLINE_PAYMENT_LINK",
    amountCents,
    status: "PENDING_LINK",
  } as const;
  const { id } = await tx.frontDeskPayment.create({
    data: {
      ...data,
      organizationId,
      paymentLinkToken: randomBytes(32).toString("base64url"),
      paymentLinkExpiresAt: visit.startTime,
      recordedByUserId: userId,
    },
    select: { id: true },
  });
  await audit(tx, session, "CREATE", RESOURCE, id, {
    before: null,
    after: { ...data, paymentLinkExpiresAt: visit.startTime.toISOString() },
  });
}

/** Withdraws the visit's unpaid links. Returns how many there were. */
export async function withdrawPaymentLinks(tx: Tx, session: Session, appointmentId: string): Promise<number> {
  const { organizationId } = session;
  const links = await tx.frontDeskPayment.findMany({
    where: { organizationId, appointmentId, ...unpaid },
    select: { id: true, status: true },
  });
  for (const { id, status } of links) {
    const deletedAt = new Date();
    await tx.frontDeskPayment.update({ where: { organizationId_id: { organizationId, id } }, data: { deletedAt } });
    await audit(tx, session, "UPDATE", RESOURCE, id, {
      before: { status, deletedAt: null },
      after: { status, deletedAt: deletedAt.toISOString() },
    });
  }
  return links.length;
}

/** Moves the links' expiry with a rescheduled visit. */
export async function movePaymentLinks(tx: Tx, session: Session, appointmentId: string, startTime: Date) {
  const { organizationId } = session;
  const links = await tx.frontDeskPayment.findMany({
    where: { organizationId, appointmentId, ...unpaid },
    select: { id: true, paymentLinkExpiresAt: true },
  });
  for (const { id, paymentLinkExpiresAt } of links) {
    if (paymentLinkExpiresAt?.getTime() === startTime.getTime()) continue;
    await tx.frontDeskPayment.update({
      where: { organizationId_id: { organizationId, id } },
      data: { paymentLinkExpiresAt: startTime },
    });
    await audit(tx, session, "UPDATE", RESOURCE, id, {
      before: { paymentLinkExpiresAt: paymentLinkExpiresAt?.toISOString() ?? null },
      after: { paymentLinkExpiresAt: startTime.toISOString() },
    });
  }
}
