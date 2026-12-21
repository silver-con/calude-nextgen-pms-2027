// The clinic's standard fees (charge master). Changing a fee never alters an
// existing claim, because claims store their own copy of the price.
import "server-only";
import { Prisma } from "@/app/generated/prisma/client";
import type { Session } from "./auth";
import { requireBillingManager } from "./billing";
import type { FeeItem } from "./billing-format";
import type { FeeInput, NewFeeInput } from "./billing-input";
import { audit, ClinicalInputError, diff } from "./clinical";
import { type DbClient, prisma } from "./prisma";

const RESOURCE = "FeeScheduleItem";
const UUID_PATTERN = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export async function listFees(organizationId: string, db: DbClient = prisma): Promise<FeeItem[]> {
  const rows = await db.feeScheduleItem.findMany({
    where: { organizationId, deletedAt: null },
    orderBy: [{ cptCode: "asc" }, { modifier: { sort: "asc", nulls: "first" } }, { createdAt: "asc" }],
  });
  return rows.map(({ id, cptCode, modifier, description, standardFeeCents, isActive, updatedAt }) => ({
    id,
    cptCode,
    modifier,
    description,
    standardFeeCents,
    isActive,
    updatedAt: updatedAt.toISOString(),
  }));
}

/** Runs a save and turns "one active fee per code" into a message staff can act on. */
async function saveFee(session: Session, work: (tx: Prisma.TransactionClient) => Promise<void>): Promise<FeeItem[]> {
  try {
    return await prisma.$transaction(async (tx) => {
      await requireBillingManager(tx, session);
      await work(tx);
      return listFees(session.organizationId, tx);
    });
  } catch (error) {
    const text = error instanceof Error ? error.message : "";
    const code = error instanceof Prisma.PrismaClientKnownRequestError ? error.code : null;
    if (code === "P2002" || text.includes("FeeScheduleItem_active_code_key")) {
      throw new ClinicalInputError("This code and modifier already have an active fee. Edit that one instead.", "cptCode");
    }
    throw error;
  }
}

export function addFee(session: Session, input: NewFeeInput) {
  return saveFee(session, async (tx) => {
    const { id } = await tx.feeScheduleItem.create({
      data: { ...input, organizationId: session.organizationId },
      select: { id: true },
    });
    await audit(tx, session, "CREATE", RESOURCE, id, { before: null, after: { ...input, isActive: true } });
  });
}

export function updateFee(session: Session, id: string, expectedUpdatedAt: string, input: FeeInput & { isActive: boolean }) {
  return saveFee(session, async (tx) => {
    const { organizationId } = session;
    if (!UUID_PATTERN.test(id)) throw new ClinicalInputError("Fee not found.");
    await tx.$queryRaw`
      SELECT "id" FROM "FeeScheduleItem"
      WHERE "organizationId" = ${organizationId}::uuid AND "id" = ${id}::uuid
      FOR UPDATE`;
    const current = await tx.feeScheduleItem.findFirst({ where: { organizationId, id, deletedAt: null } });
    if (!current) throw new ClinicalInputError("Fee not found.");
    if (current.updatedAt.toISOString() !== expectedUpdatedAt) {
      throw new ClinicalInputError("Someone else changed this fee. Reload the page to see the latest version.");
    }
    const { description, standardFeeCents, isActive } = current;
    const { keys, changes } = diff({ description, standardFeeCents, isActive }, input);
    if (keys.length === 0) return;
    await tx.feeScheduleItem.update({ where: { organizationId_id: { organizationId, id } }, data: input });
    await audit(tx, session, "UPDATE", RESOURCE, id, changes);
  });
}
