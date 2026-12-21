// The printable superbill and patient receipt. Every query is limited to the
// session's organization.
import "server-only";
import { letterheadLocation, letterheadOrganization, toLetterhead } from "@/src/components/print/letterhead";
import { recordAuditLog } from "./audit";
import type { Session } from "./auth";
import { loadClaim } from "./billing";
import type { LedgerEntry } from "./billing-format";
import { fullName } from "./patient-format";
import { PAYMENT_METHOD_LABELS, PAYMENT_TYPE_LABELS } from "./payment-format";
import { prisma } from "./prisma";

/**
 * Everything on the receipt. Records the HIPAA EXPORT entry before returning
 * it, so nothing is shown if the audit fails. Null when the claim is not in
 * this organization; that records nothing.
 */
export async function openSuperbillReceipt(session: Session, superbillId: string) {
  const { organizationId } = session;
  const claim = await loadClaim(organizationId, superbillId);
  if (!claim) return null;
  const row = await prisma.superbill.findFirst({
    where: { organizationId, id: claim.id, deletedAt: null },
    select: {
      organization: { select: letterheadOrganization },
      location: { select: letterheadLocation },
      patient: { select: { firstName: true, middleName: true, lastName: true } },
      transactions: {
        where: { organizationId, frontDeskPaymentId: { not: null } },
        select: { id: true, frontDeskPayment: { select: { paymentType: true, paymentMethod: true } } },
      },
    },
  });
  if (!row) return null;

  const deskPayments = new Map(
    row.transactions.flatMap(({ id, frontDeskPayment: payment }): [string, string][] =>
      payment
        ? [[id, `Front desk: ${PAYMENT_TYPE_LABELS[payment.paymentType]}, ${PAYMENT_METHOD_LABELS[payment.paymentMethod]}`]]
        : [],
    ),
  );
  // An entry made in error and its reversal cancel out, so neither is printed.
  const entries = claim.transactions.filter(({ isReversal, isReversed }) => !isReversal && !isReversed);
  const total = (type: LedgerEntry["type"]) =>
    entries.reduce((sum, entry) => sum + (entry.type === type ? entry.amountCents : 0), 0);

  await recordAuditLog({ action: "EXPORT", resourceType: "SuperbillReceipt", resourceId: claim.id }, { session });
  return {
    claim,
    letterhead: toLetterhead(row.organization, row.location),
    patientName: fullName(row.patient),
    entries: entries.map((entry) => ({ ...entry, deskPayment: deskPayments.get(entry.id) ?? null })),
    contractualCents: total("CONTRACTUAL_ADJUSTMENT"),
    writeOffCents: total("WRITEOFF"),
    hasRefunds: entries.some(({ type }) => type === "REFUND"),
  };
}
