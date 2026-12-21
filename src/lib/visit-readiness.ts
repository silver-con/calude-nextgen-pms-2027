// What the front desk should sort out before a visit, for a whole list of
// visits at once. Every query is limited to one organization, and a query runs
// only when the user may see its result.
import "server-only";
import type { SuperbillStatus } from "@/app/generated/prisma/enums";
import type { ScheduleAccess, VisitReadiness } from "./appointment-format";
import { prisma } from "./prisma";

/** The only claims the desk can take money for: every payer has finished. */
export const COLLECTABLE = "PATIENT_BALANCE" satisfies SuperbillStatus;
/** Claims a payer has already answered, with money still open. */
export const PAST_BALANCE: SuperbillStatus[] = [COLLECTABLE, "PARTIALLY_PAID"];

type Visit = { id: string; patientId: string; encounterId: string | null };

export async function loadReadiness(organizationId: string, visits: Visit[], access: ScheduleAccess) {
  const patientId = { in: [...new Set(visits.map((visit) => visit.patientId))] };
  const live = { organizationId, patientId, deletedAt: null };
  const seesBalances = access.canCollect && visits.length > 0;
  const seesChart = access.canOpenChart && visits.length > 0;
  const [claims, policies, cards, requests] = await Promise.all([
    seesBalances
      ? prisma.superbill.findMany({
          where: { ...live, status: { in: PAST_BALANCE }, balanceDueCents: { gt: 0 } },
          select: { patientId: true, encounterId: true, balanceDueCents: true },
        })
      : [],
    seesChart
      ? prisma.patientInsurance.findMany({
          where: { ...live, isActive: true, coverageType: { not: "SELF_PAY" } },
          distinct: ["patientId"],
          select: { patientId: true },
        })
      : [],
    seesChart
      ? prisma.patientDocument.findMany({
          where: { ...live, category: "INSURANCE_CARD" },
          distinct: ["patientId"],
          select: { patientId: true },
        })
      : [],
    seesChart
      ? prisma.priorAuthorization.findMany({
          where: { ...live, status: { in: ["SUBMITTED", "PENDING_INFO"] } },
          distinct: ["patientId"],
          select: { patientId: true },
        })
      : [],
  ]);
  const ids = (rows: { patientId: string }[]) => new Set(rows.map((row) => row.patientId));
  const [insured, hasCard, waiting] = [ids(policies), ids(cards), ids(requests)];
  return new Map(
    visits.map((visit): [string, VisitReadiness] => [
      visit.id,
      {
        // This visit's own claim is not a past balance.
        pastBalanceCents: claims
          .filter((claim) => claim.patientId === visit.patientId && claim.encounterId !== visit.encounterId)
          .reduce((sum, { balanceDueCents }) => sum + balanceDueCents, 0),
        missingCard: insured.has(visit.patientId) && !hasCard.has(visit.patientId),
        priorAuthPending: waiting.has(visit.patientId),
      },
    ]),
  );
}
