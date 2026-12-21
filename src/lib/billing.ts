// Billing workqueue, claims and the payment ledger. Every query is limited to
// the session's organization, and every change is saved in one transaction with
// its AuditLog row. Database triggers own the claim totals, freeze claims that
// leave DRAFT and keep the ledger append-only, so this file never writes totals.
import "server-only";
import type { Prisma } from "@/app/generated/prisma/client";
import type { CoverageType, SuperbillStatus } from "@/app/generated/prisma/enums";
import { recordAuditLog } from "./audit";
import { ForbiddenError, getEffectivePermissions, type Session } from "./auth";
import {
  type BillingAccess,
  canTakeAction,
  type ClaimAction,
  type ClaimDetail,
  type ClaimPayer,
  formatCents,
  type ReadyVisit,
  statusAfterEntry,
  totalsAfter,
} from "./billing-format";
import type { ClaimDraftInput, ClaimsQuery, TransactionInput } from "./billing-input";
import { audit, ClinicalInputError, diff } from "./clinical";
import { localDateTimeIn } from "./clinical-input";
import { procedureTag } from "./encounter-format";
import { PAYMENT_METHOD_LABELS, PAYMENT_TYPE_LABELS } from "./payment-format";
import { toIsoDate } from "./patient-format";
import { VIEW_PATIENTS } from "./patients";
import { type DbClient, prisma } from "./prisma";

export const VIEW_BILLING = "billing.view";
export const MANAGE_BILLING = "billing.manage";
export const CLAIM_PAGE_SIZE = 25;
const READY_LIMIT = 50;

const RESOURCE = "Superbill";
const UUID_PATTERN = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const NOT_FOUND = "Claim not found.";
const STALE_MESSAGE = "Someone else changed this claim after you opened it. Reload the page to see the latest version.";

type Tx = Prisma.TransactionClient;

const personName = (user: { firstName: string; lastName: string }) => `${user.firstName} ${user.lastName}`;
const listName = (patient: { firstName: string; lastName: string }) => `${patient.lastName}, ${patient.firstName}`;

/** The location's time zone, or the organization's when it has none of its own. */
const timeZoneOf = (row: { location: { timezone: string | null }; organization: { timezone: string } }) =>
  row.location.timezone ?? row.organization.timezone;

export function getBillingAccess(permissions: ReadonlySet<string>): BillingAccess {
  const canView = permissions.has(VIEW_BILLING);
  return {
    canView,
    canManage: canView && permissions.has(MANAGE_BILLING),
    canOpenChart: permissions.has(VIEW_PATIENTS),
  };
}

/** Reads permissions inside the transaction, so a revoked permission stops the save. */
export async function requireBillingManager(tx: Tx, session: Session) {
  const permissions = await getEffectivePermissions(session.userId, session.organizationId, tx);
  for (const key of [VIEW_BILLING, MANAGE_BILLING]) if (!permissions.has(key)) throw new ForbiddenError(key);
}

// ─── Dashboard ──────────────────────────────────────────────

const liveClaims = (organizationId: string) =>
  ({ organizationId, deletedAt: null, status: { not: "VOID" } }) satisfies Prisma.SuperbillWhereInput;

/** Clinic-wide totals over every claim that is not void, for all dates. */
export async function loadBillingTotals(organizationId: string) {
  const where = liveClaims(organizationId);
  const writeOffs = { organizationId, type: "WRITEOFF", superbill: where } satisfies Prisma.BillingTransactionWhereInput;
  const [totals, credits, posted, reversed] = await Promise.all([
    prisma.superbill.aggregate({
      where,
      _sum: {
        totalChargeCents: true,
        insurancePaidCents: true,
        adjustmentCents: true,
        patientPaidCents: true,
        balanceDueCents: true,
      },
    }),
    prisma.superbill.aggregate({ where: { ...where, balanceDueCents: { lt: 0 } }, _sum: { balanceDueCents: true } }),
    prisma.billingTransaction.aggregate({ where: { ...writeOffs, reversesTransactionId: null }, _sum: { amountCents: true } }),
    prisma.billingTransaction.aggregate({
      where: { ...writeOffs, reversesTransactionId: { not: null } },
      _sum: { amountCents: true },
    }),
  ]);
  const adjustmentCents = totals._sum.adjustmentCents ?? 0;
  const writeOffCents = (posted._sum.amountCents ?? 0) - (reversed._sum.amountCents ?? 0);
  return {
    totalChargeCents: totals._sum.totalChargeCents ?? 0,
    insurancePaidCents: totals._sum.insurancePaidCents ?? 0,
    adjustmentCents,
    writeOffCents,
    contractualCents: adjustmentCents - writeOffCents,
    patientPaidCents: totals._sum.patientPaidCents ?? 0,
    balanceDueCents: totals._sum.balanceDueCents ?? 0,
    creditCents: -(credits._sum.balanceDueCents ?? 0),
  };
}

const activePolicies = {
  where: { deletedAt: null, isActive: true, priority: { in: ["PRIMARY", "SECONDARY"] } },
  select: { id: true, priority: true, coverageType: true, payerName: true, memberId: true },
} satisfies Prisma.Patient$insurancesArgs;

type Policy = Prisma.PatientInsuranceGetPayload<Pick<typeof activePolicies, "select">>;

/** The policies a new claim bills. Without a primary policy the claim is self-pay. */
function choosePayers(policies: Policy[]) {
  const primary = policies.find(({ priority }) => priority === "PRIMARY") ?? null;
  const isSelfPay = !primary || primary.coverageType === "SELF_PAY";
  const secondary = isSelfPay ? null : (policies.find(({ priority }) => priority === "SECONDARY") ?? null);
  return { primary, secondary, payerName: primary?.payerName ?? "Self Pay" };
}

/** Signed visits with no live claim, oldest first. */
export async function listReadyVisits(organizationId: string): Promise<{ visits: ReadyVisit[]; total: number }> {
  const where: Prisma.EncounterWhereInput = {
    organizationId,
    deletedAt: null,
    status: { in: ["SIGNED", "AMENDED"] },
    superbills: { none: { deletedAt: null, status: { not: "VOID" } } },
  };
  const [total, rows] = await Promise.all([
    prisma.encounter.count({ where }),
    prisma.encounter.findMany({
      where,
      orderBy: [{ encounterDate: "asc" }, { id: "asc" }],
      take: READY_LIMIT,
      select: {
        id: true,
        encounterDate: true,
        location: { select: { timezone: true } },
        organization: { select: { timezone: true } },
        provider: { select: { firstName: true, lastName: true } },
        patient: { select: { id: true, mrn: true, firstName: true, lastName: true, insurances: activePolicies } },
        diagnoses: { where: { deletedAt: null }, orderBy: { sequence: "asc" }, select: { icd10Code: true } },
        procedures: {
          where: { deletedAt: null },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
          select: { cptCode: true, modifier: true, units: true },
        },
      },
    }),
  ]);
  return {
    total,
    visits: rows.map((row) => ({
      encounterId: row.id,
      visitDate: row.encounterDate.toISOString(),
      timeZone: timeZoneOf(row),
      patient: { id: row.patient.id, mrn: row.patient.mrn, name: listName(row.patient) },
      provider: personName(row.provider),
      diagnoses: row.diagnoses.map(({ icd10Code }) => icd10Code),
      procedures: row.procedures.map(procedureTag),
      payer: choosePayers(row.patient.insurances).payerName,
    })),
  };
}

const startsWith = (value: string) => ({ startsWith: value, mode: "insensitive" as const });

/** Claim number, MRN or patient name ("Last, First" too). A bare number can be either kind of number. */
function searchClaims(q: string): Prisma.SuperbillWhereInput {
  if (!q) return {};
  const number = q.match(/^(clm|mrn)?[\s-]*(\d{1,9})$/i);
  if (number) {
    const kind = number[1]?.toLowerCase();
    const digits = number[2].padStart(6, "0");
    const matches: Prisma.SuperbillWhereInput[] = [];
    if (kind !== "mrn") matches.push({ claimNumber: `CLM-${digits}` });
    if (kind !== "clm") matches.push({ patient: { mrn: `MRN-${digits}` } });
    return { OR: matches };
  }
  const comma = q.indexOf(",");
  if (comma >= 0) {
    const last = q.slice(0, comma).trim();
    const first = q.slice(comma + 1).trim();
    return {
      patient: {
        lastName: startsWith(last),
        ...(first && { OR: [{ firstName: startsWith(first) }, { preferredName: startsWith(first) }] }),
      },
    };
  }
  return {
    patient: {
      AND: q
        .split(/\s+/)
        .slice(0, 4)
        .map((term) => ({
          OR: [
            { firstName: startsWith(term) },
            { lastName: startsWith(term) },
            { preferredName: startsWith(term) },
            { middleName: startsWith(term) },
          ],
        })),
    },
  };
}

/** One page of claims, newest first. A page past the end returns the last page. */
export async function listClaims(organizationId: string, query: ClaimsQuery) {
  const where: Prisma.SuperbillWhereInput = {
    ...searchClaims(query.q),
    organizationId,
    deletedAt: null,
    ...(query.status !== "ALL" && { status: query.status }),
  };
  const total = await prisma.superbill.count({ where });
  const pageCount = Math.max(1, Math.ceil(total / CLAIM_PAGE_SIZE));
  const page = Math.min(query.page, pageCount);
  const rows = await prisma.superbill.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * CLAIM_PAGE_SIZE,
    take: CLAIM_PAGE_SIZE,
    select: {
      id: true,
      claimNumber: true,
      status: true,
      payerNameSnapshot: true,
      totalChargeCents: true,
      balanceDueCents: true,
      encounter: { select: { encounterDate: true } },
      location: { select: { timezone: true } },
      organization: { select: { timezone: true } },
      patient: { select: { mrn: true, firstName: true, lastName: true } },
    },
  });
  return {
    total,
    page,
    pageCount,
    claims: rows.map((row) => ({
      id: row.id,
      claimNumber: row.claimNumber,
      status: row.status,
      payer: row.payerNameSnapshot,
      totalChargeCents: row.totalChargeCents,
      balanceDueCents: row.balanceDueCents,
      visitDate: row.encounter.encounterDate.toISOString(),
      timeZone: timeZoneOf(row),
      patient: { mrn: row.patient.mrn, name: listName(row.patient) },
    })),
  };
}

// ─── One claim ──────────────────────────────────────────────

const policySelect = {
  coverageType: true,
  payerName: true,
  memberId: true,
  effectiveDate: true,
  terminationDate: true,
} satisfies Prisma.PatientInsuranceSelect;

const claimInclude = {
  patient: { select: { id: true, mrn: true, firstName: true, lastName: true } },
  encounter: { select: { encounterDate: true } },
  provider: { select: { firstName: true, lastName: true } },
  createdBy: { select: { firstName: true, lastName: true } },
  location: { select: { name: true, timezone: true } },
  organization: { select: { timezone: true } },
  primaryInsurance: { select: policySelect },
  secondaryInsurance: { select: policySelect },
  diagnoses: { where: { deletedAt: null }, orderBy: { sequence: "asc" } },
  lineItems: { where: { deletedAt: null }, orderBy: { sequence: "asc" } },
  transactions: {
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    include: { recordedBy: { select: { firstName: true, lastName: true } }, reversedBy: { select: { id: true } } },
  },
} satisfies Prisma.SuperbillInclude;

type ClaimRow = Prisma.SuperbillGetPayload<{ include: typeof claimInclude }>;

const loadClaimRow = (db: DbClient, organizationId: string, id: string): Promise<ClaimRow | null> =>
  db.superbill.findFirst({ where: { organizationId, id, deletedAt: null }, include: claimInclude });

const isSelfPay = (row: { primaryInsurance: { coverageType: CoverageType } | null }) =>
  !row.primaryInsurance || row.primaryInsurance.coverageType === "SELF_PAY";

function toClaimDetail(row: ClaimRow): ClaimDetail {
  const timeZone = timeZoneOf(row);
  const visitDay = localDateTimeIn(timeZone, row.encounter.encounterDate).slice(0, 10);
  const payer = (policy: NonNullable<ClaimRow["primaryInsurance"]>): ClaimPayer => ({
    name: policy.payerName,
    memberId: policy.memberId,
    coverageType: policy.coverageType,
    outsideCoverageDates:
      (policy.effectiveDate !== null && toIsoDate(policy.effectiveDate) > visitDay) ||
      (policy.terminationDate !== null && toIsoDate(policy.terminationDate) < visitDay),
  });
  return {
    id: row.id,
    claimNumber: row.claimNumber,
    status: row.status,
    visitDate: row.encounter.encounterDate.toISOString(),
    timeZone,
    patient: { id: row.patient.id, mrn: row.patient.mrn, name: listName(row.patient) },
    provider: personName(row.provider),
    facility: row.location.name,
    placeOfServiceCode: row.placeOfServiceCode,
    isSelfPay: isSelfPay(row),
    primary: {
      ...(row.primaryInsurance ? payer(row.primaryInsurance) : { coverageType: null, outsideCoverageDates: false }),
      name: row.payerNameSnapshot,
      memberId: row.memberIdSnapshot,
    },
    secondary: row.secondaryInsurance && payer(row.secondaryInsurance),
    submittedAt: row.submittedAt?.toISOString() ?? null,
    denialReason: row.denialReason,
    notes: row.notes,
    totalChargeCents: row.totalChargeCents,
    insurancePaidCents: row.insurancePaidCents,
    adjustmentCents: row.adjustmentCents,
    patientPaidCents: row.patientPaidCents,
    balanceDueCents: row.balanceDueCents,
    createdBy: personName(row.createdBy),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    diagnoses: row.diagnoses.map(({ id, icd10Code, description, sequence }) => ({ id, icd10Code, description, sequence })),
    lines: row.lineItems.map((item) => ({
      id: item.id,
      sequence: item.sequence,
      cptCode: item.cptCode,
      modifier: item.modifier,
      description: item.description,
      diagnosisPointers: item.diagnosisPointers,
      units: item.units,
      unitChargeCents: item.unitChargeCents,
      lineTotalCents: item.lineTotalCents,
    })),
    transactions: row.transactions.map((entry) => ({
      id: entry.id,
      transactionDate: toIsoDate(entry.transactionDate),
      source: entry.source,
      type: entry.type,
      amountCents: entry.amountCents,
      referenceNumber: entry.referenceNumber,
      notes: entry.notes,
      recordedBy: personName(entry.recordedBy),
      createdAt: entry.createdAt.toISOString(),
      isReversal: entry.reversesTransactionId !== null,
      isReversed: entry.reversedBy !== null,
    })),
  };
}

/** Records no audit entry: the caller must record the VIEW or EXPORT. Null when it is not in this organization. */
export async function loadClaim(organizationId: string, id: string): Promise<ClaimDetail | null> {
  if (!UUID_PATTERN.test(id)) return null;
  const row = await loadClaimRow(prisma, organizationId, id);
  return row && toClaimDetail(row);
}

/** Loads a claim for the page and records the HIPAA VIEW entry. Null when it is not in this organization. */
export async function openClaim(session: Session, id: string): Promise<ClaimDetail | null> {
  const claim = await loadClaim(session.organizationId, id);
  if (!claim) return null;
  await recordAuditLog({ action: "VIEW", resourceType: RESOURCE, resourceId: claim.id }, { session });
  return claim;
}

// ─── Saving ─────────────────────────────────────────────────

/** The claim fields recorded in the audit log. */
function snapshot(row: ClaimRow) {
  return {
    status: row.status,
    submittedAt: row.submittedAt?.toISOString() ?? null,
    denialReason: row.denialReason,
    placeOfServiceCode: row.placeOfServiceCode,
    notes: row.notes,
    totalChargeCents: row.totalChargeCents,
    insurancePaidCents: row.insurancePaidCents,
    adjustmentCents: row.adjustmentCents,
    patientPaidCents: row.patientPaidCents,
    balanceDueCents: row.balanceDueCents,
    diagnoses: row.diagnoses.map(({ sequence, icd10Code, description }) => ({ sequence, icd10Code, description })),
    lineItems: row.lineItems.map((item) => ({
      sequence: item.sequence,
      cptCode: item.cptCode,
      modifier: item.modifier,
      description: item.description,
      diagnosisPointers: item.diagnosisPointers,
      units: item.units,
      unitChargeCents: item.unitChargeCents,
      lineTotalCents: item.lineTotalCents,
    })),
  };
}

const claimKey = (organizationId: string, id: string) => ({ organizationId_id: { organizationId, id } });

/**
 * Locks the claim, checks the permission and that the claim is the version the
 * user was looking at, runs `work`, then records an UPDATE with whatever
 * changed. Returns the fresh claim.
 */
async function changeClaim(
  session: Session,
  id: string,
  expectedUpdatedAt: string,
  work: (tx: Tx, current: ClaimRow) => Promise<void>,
): Promise<ClaimDetail> {
  const { organizationId } = session;
  if (!UUID_PATTERN.test(id)) throw new ClinicalInputError(NOT_FOUND);

  return prisma.$transaction(async (tx) => {
    await requireBillingManager(tx, session);
    await tx.$queryRaw`
      SELECT "id" FROM "Superbill"
      WHERE "organizationId" = ${organizationId}::uuid AND "id" = ${id}::uuid
      FOR UPDATE`;
    const current = await loadClaimRow(tx, organizationId, id);
    if (!current) throw new ClinicalInputError(NOT_FOUND);
    if (current.updatedAt.toISOString() !== expectedUpdatedAt) throw new ClinicalInputError(STALE_MESSAGE);

    await work(tx, current);

    const saved = await loadClaimRow(tx, organizationId, id);
    if (!saved) throw new ClinicalInputError(NOT_FOUND);
    const { keys, changes } = diff(snapshot(current), snapshot(saved));
    if (keys.length > 0) await audit(tx, session, "UPDATE", RESOURCE, id, changes);
    return toClaimDetail(saved);
  });
}

/** Creates a draft claim from a signed visit and returns its id. */
export async function generateSuperbill(session: Session, encounterId: string): Promise<string> {
  const { organizationId } = session;
  if (!UUID_PATTERN.test(encounterId)) throw new ClinicalInputError("Visit not found.");

  return prisma.$transaction(async (tx) => {
    await requireBillingManager(tx, session);
    // Two people billing the same visit take turns, so the second sees the first's claim.
    await tx.$queryRaw`
      SELECT "id" FROM "Encounter"
      WHERE "organizationId" = ${organizationId}::uuid AND "id" = ${encounterId}::uuid
      FOR UPDATE`;
    const visit = await tx.encounter.findFirst({
      where: { organizationId, id: encounterId, deletedAt: null },
      include: {
        location: { select: { type: true } },
        patient: { select: { insurances: activePolicies } },
        diagnoses: { where: { deletedAt: null }, orderBy: { sequence: "asc" } },
        procedures: { where: { deletedAt: null }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] },
        superbills: { where: { deletedAt: null, status: { not: "VOID" } }, select: { claimNumber: true } },
      },
    });
    if (!visit) throw new ClinicalInputError("Visit not found.");
    if (visit.status === "DRAFT") throw new ClinicalInputError("The visit note must be signed before it can be billed.");
    if (visit.superbills.length > 0) {
      throw new ClinicalInputError(`This visit already has claim ${visit.superbills[0].claimNumber}. Reload the page.`);
    }

    const fees = await tx.feeScheduleItem.findMany({
      where: {
        organizationId,
        isActive: true,
        deletedAt: null,
        cptCode: { in: visit.procedures.map(({ cptCode }) => cptCode) },
      },
      select: { cptCode: true, modifier: true, standardFeeCents: true },
    });
    const lines = visit.procedures.map((procedure, index) => {
      const modifiers = procedure.modifier?.split(",") ?? [];
      const matching = fees.filter(({ cptCode }) => cptCode === procedure.cptCode);
      // A fee for one of the line's modifiers (such as TC) wins over the base fee. No fee on file is $0.
      const fee =
        matching.find(({ modifier }) => modifier !== null && modifiers.includes(modifier)) ??
        matching.find(({ modifier }) => modifier === null);
      const unitChargeCents = fee?.standardFeeCents ?? 0;
      return {
        sequence: index + 1,
        cptCode: procedure.cptCode,
        modifier: procedure.modifier,
        description: procedure.description,
        diagnosisPointers: procedure.linkedDiagnosisSequence,
        units: procedure.units,
        unitChargeCents,
        lineTotalCents: procedure.units * unitChargeCents,
      };
    });
    const diagnoses = visit.diagnoses.map(({ sequence, icd10Code, description }) => ({ sequence, icd10Code, description }));
    const { primary, secondary, payerName } = choosePayers(visit.patient.insurances);
    const isTelehealth = visit.visitType === "TELEHEALTH" || visit.location.type === "TELEHEALTH";

    // Locks this organization's counter row until the transaction ends.
    const [{ lastValue }] = await tx.$queryRaw<{ lastValue: number }[]>`
      INSERT INTO "OrganizationSequence" ("organizationId", "key", "lastValue", "updatedAt")
      VALUES (${organizationId}::uuid, 'CLM', 1001, now())
      ON CONFLICT ("organizationId", "key")
      DO UPDATE SET "lastValue" = "OrganizationSequence"."lastValue" + 1, "updatedAt" = now()
      RETURNING "lastValue"`;

    const header = {
      claimNumber: `CLM-${String(lastValue).padStart(6, "0")}`,
      encounterId: visit.id,
      patientId: visit.patientId,
      providerId: visit.providerId,
      locationId: visit.locationId,
      primaryInsuranceId: primary?.id ?? null,
      secondaryInsuranceId: secondary?.id ?? null,
      payerNameSnapshot: payerName,
      memberIdSnapshot: primary?.memberId ?? null,
      // Biller can switch to "02" on the draft when the patient was not at home.
      placeOfServiceCode: isTelehealth ? "10" : "11",
    };
    const { id } = await tx.superbill.create({
      data: {
        ...header,
        organizationId,
        createdByUserId: session.userId,
        // organizationId comes from the claim through the composite FK.
        diagnoses: { create: diagnoses },
        lineItems: { create: lines },
      },
      select: { id: true },
    });
    await audit(tx, session, "CREATE", RESOURCE, id, {
      before: null,
      after: { ...header, status: "DRAFT", diagnoses, lineItems: lines },
    });
    await applyVisitPayments(tx, session, { encounterId: visit.id, patientId: visit.patientId, superbillId: id });
    return id;
  });
}

/** Splits the submitted rows into removed, changed and new ones, compared with the saved rows. */
function planRows<T extends { id: string }, I extends { id: string | null; sequence: number }>(existing: T[], rows: I[]) {
  const byId = new Map(existing.map((row) => [row.id, row]));
  const kept = new Set<string>();
  const changed: { id: string; data: Omit<I, "id"> }[] = [];
  const added: Omit<I, "id">[] = [];
  for (const { id, ...data } of rows) {
    if (id === null) {
      added.push(data);
      continue;
    }
    const old = byId.get(id);
    if (!old || kept.has(id)) throw new ClinicalInputError(STALE_MESSAGE);
    kept.add(id);
    const saved = old as Record<string, unknown>;
    if (Object.entries(data).some(([key, value]) => saved[key] !== value)) changed.push({ id, data });
  }
  const removed = existing.filter(({ id }) => !kept.has(id)).map(({ id }) => id);
  // Sequence (and ICD-10 code) is unique among live rows, so swapping two rows
  // would collide halfway. Changed rows step out of the live set, then come back.
  return { stepOut: [...removed, ...changed.map(({ id }) => id)], changed, added };
}

export async function saveClaimDraft(session: Session, id: string, expectedUpdatedAt: string, input: ClaimDraftInput) {
  const { organizationId } = session;
  return changeClaim(session, id, expectedUpdatedAt, async (tx, current) => {
    if (current.status !== "DRAFT") throw new ClinicalInputError("Only a draft claim can be edited.");
    const scope = { organizationId, superbillId: id };
    const deletedAt = new Date();

    const diagnoses = planRows(current.diagnoses, input.diagnoses);
    if (diagnoses.stepOut.length > 0) {
      await tx.superbillDiagnosis.updateMany({ where: { ...scope, id: { in: diagnoses.stepOut } }, data: { deletedAt } });
    }
    for (const row of diagnoses.changed) {
      await tx.superbillDiagnosis.update({ where: claimKey(organizationId, row.id), data: { ...row.data, deletedAt: null } });
    }
    for (const row of diagnoses.added) await tx.superbillDiagnosis.create({ data: { ...scope, ...row } });

    const lines = planRows(current.lineItems, input.lines);
    if (lines.stepOut.length > 0) {
      await tx.superbillLineItem.updateMany({ where: { ...scope, id: { in: lines.stepOut } }, data: { deletedAt } });
    }
    for (const row of lines.changed) {
      await tx.superbillLineItem.update({ where: claimKey(organizationId, row.id), data: { ...row.data, deletedAt: null } });
    }
    for (const row of lines.added) await tx.superbillLineItem.create({ data: { ...scope, ...row } });

    await tx.superbill.update({
      where: claimKey(organizationId, id),
      data: { placeOfServiceCode: input.placeOfServiceCode, notes: input.notes },
    });
  });
}

/** What still has to be fixed before a claim can leave DRAFT. The database checks the same things. */
function checkReady(claim: ClaimRow) {
  if (claim.lineItems.length === 0) throw new ClinicalInputError("Add at least one charge line first.");
  const sequences = new Set(claim.diagnoses.map(({ sequence }) => String(sequence)));
  const unlinked = claim.lineItems.find(
    ({ diagnosisPointers }) => !diagnosisPointers || diagnosisPointers.split(",").some((pointer) => !sequences.has(pointer)),
  );
  if (unlinked) {
    throw new ClinicalInputError(`Line ${unlinked.sequence} (${unlinked.cptCode}) needs a diagnosis pointer first.`);
  }
}

const TARGET_STATUS: Record<ClaimAction, SuperbillStatus> = {
  ready: "READY_TO_SUBMIT",
  draft: "DRAFT",
  submit: "SUBMITTED",
  accept: "ACCEPTED",
  deny: "DENIED",
  "bill-patient": "PATIENT_BALANCE",
  void: "VOID",
};

export async function changeClaimStatus(
  session: Session,
  id: string,
  expectedUpdatedAt: string,
  action: ClaimAction,
  denialReason: string | null,
) {
  return changeClaim(session, id, expectedUpdatedAt, async (tx, current) => {
    if (!canTakeAction({ ...current, isSelfPay: isSelfPay(current) }, action)) {
      throw new ClinicalInputError(
        action === "void" && current.status !== "VOID"
          ? "Reverse or refund every payment and adjustment before voiding this claim."
          : "This step isn't available for the claim's current status.",
      );
    }
    if (action === "ready") checkReady(current);
    if (action === "deny" && !denialReason) throw new ClinicalInputError("Enter the denial reason.");
    await tx.superbill.update({
      where: claimKey(session.organizationId, id),
      data: {
        status: TARGET_STATUS[action],
        ...(action === "submit" && { submittedAt: new Date() }),
        ...(action === "deny" && { denialReason }),
      },
    });
  });
}

/** Posts one paid front-desk payment to a claim, in full, as a patient payment. */
export async function postFrontDeskPayment(tx: Tx, session: Session, superbillId: string, paymentId: string) {
  const { organizationId } = session;
  await tx.$queryRaw`
    SELECT "id" FROM "Superbill"
    WHERE "organizationId" = ${organizationId}::uuid AND "id" = ${superbillId}::uuid
    FOR UPDATE`;
  const current = await loadClaimRow(tx, organizationId, superbillId);
  if (!current || current.status === "VOID") throw new ClinicalInputError(NOT_FOUND);
  const payment = await tx.frontDeskPayment.findFirstOrThrow({
    where: { organizationId, id: paymentId, patientId: current.patient.id, status: "PAID", superbillId: null },
  });
  const entry: TransactionInput = {
    type: "PAYMENT",
    source: "PATIENT",
    amountCents: payment.amountCents,
    transactionDate: new Date(`${localDateTimeIn(timeZoneOf(current), payment.paidAt!).slice(0, 10)}T00:00:00Z`),
    referenceNumber: payment.externalReference?.slice(0, 100) ?? null,
    notes: `${PAYMENT_TYPE_LABELS[payment.paymentType]} (${PAYMENT_METHOD_LABELS[payment.paymentMethod]}), taken by the front desk`,
  };
  await addEntry(tx, session, current, entry, null, paymentId);
  await audit(tx, session, "UPDATE", "FrontDeskPayment", paymentId, {
    before: { superbillId: null },
    after: { superbillId },
  });
  const saved = await loadClaimRow(tx, organizationId, superbillId);
  if (!saved) throw new ClinicalInputError(NOT_FOUND);
  await audit(tx, session, "UPDATE", RESOURCE, superbillId, diff(snapshot(current), snapshot(saved)).changes);
}

/**
 * Credits a new claim with the visit's own paid payments and any not tied to a
 * visit. A payment for another visit waits for that visit's claim. A payment
 * on an older balance comes back only to a replacement for the claim it paid.
 */
async function applyVisitPayments(
  tx: Tx,
  session: Session,
  { encounterId, patientId, superbillId }: { encounterId: string; patientId: string; superbillId: string },
) {
  const { organizationId } = session;
  const payments = await tx.frontDeskPayment.findMany({
    where: {
      organizationId,
      patientId,
      status: "PAID",
      superbillId: null,
      deletedAt: null,
      OR: [
        { appointmentId: null },
        { paymentType: { not: "PREVIOUS_BALANCE" }, appointment: { encounterId } },
        { paymentType: "PREVIOUS_BALANCE", billingTransactions: { some: { superbill: { encounterId } } } },
      ],
    },
    orderBy: [{ paidAt: "asc" }, { id: "asc" }],
    select: { id: true },
  });
  for (const { id } of payments) await postFrontDeskPayment(tx, session, superbillId, id);
}

/** Adds one ledger row and moves the claim's status when the new balance calls for it. */
async function addEntry(
  tx: Tx,
  session: Session,
  current: ClaimRow,
  input: TransactionInput,
  reversesTransactionId: string | null,
  frontDeskPaymentId: string | null = null,
) {
  const { organizationId } = session;
  const isReversal = reversesTransactionId !== null;
  const entry = { ...input, isReversal };
  const totals = totalsAfter(current, entry);
  if (totals.insurancePaidCents < 0 || totals.adjustmentCents < 0 || totals.patientPaidCents < 0) {
    if (isReversal) throw new ClinicalInputError("Reverse the refund first. This money was already returned.");
    const paid = input.source === "PATIENT" ? current.patientPaidCents : current.insurancePaidCents;
    throw new ClinicalInputError(`A refund can't be more than the ${formatCents(paid)} received.`, "amount");
  }

  const status = statusAfterEntry({ ...current, isSelfPay: isSelfPay(current) }, totals, entry);
  const setStatus = () => tx.superbill.update({ where: claimKey(organizationId, current.id), data: { status } });
  // PAID needs a balance of 0 or less, so a claim leaves PAID before the entry and becomes PAID after it.
  if (status !== current.status && status !== "PAID") await setStatus();
  const data = { ...input, superbillId: current.id, reversesTransactionId, frontDeskPaymentId };
  const { id } = await tx.billingTransaction.create({
    data: { ...data, organizationId, recordedByUserId: session.userId },
    select: { id: true },
  });
  if (status !== current.status && status === "PAID") await setStatus();

  await audit(tx, session, "CREATE", "BillingTransaction", id, {
    before: null,
    after: { ...data, claimNumber: current.claimNumber, transactionDate: toIsoDate(input.transactionDate) },
  });
}

export async function postTransaction(session: Session, id: string, expectedUpdatedAt: string, input: TransactionInput) {
  return changeClaim(session, id, expectedUpdatedAt, async (tx, current) => {
    if (current.status === "VOID") throw new ClinicalInputError("Nothing can be posted to a void claim.");
    if (input.source === "INSURANCE_PRIMARY" || input.source === "INSURANCE_SECONDARY") {
      if (isSelfPay(current)) throw new ClinicalInputError("This is a self-pay claim.", "source");
      if (!current.submittedAt) {
        throw new ClinicalInputError("Submit the claim before posting insurance entries.", "source");
      }
      if (input.source === "INSURANCE_SECONDARY" && !current.secondaryInsuranceId) {
        throw new ClinicalInputError("This claim has no secondary insurance.", "source");
      }
    }
    await addEntry(tx, session, current, input, null);
  });
}

/** Cancels an entry made in error by adding an opposite row dated today. */
export async function reverseTransaction(
  session: Session,
  id: string,
  expectedUpdatedAt: string,
  transactionId: string,
  reason: string,
  today: Date,
) {
  return changeClaim(session, id, expectedUpdatedAt, async (tx, current) => {
    const original = current.transactions.find((entry) => entry.id === transactionId);
    if (!original || current.status === "VOID") throw new ClinicalInputError("Ledger entry not found.");
    if (original.reversesTransactionId || original.reversedBy) {
      throw new ClinicalInputError("This entry can't be reversed again.");
    }
    const { type, source, amountCents, referenceNumber } = original;
    await addEntry(
      tx,
      session,
      current,
      { type, source, amountCents, referenceNumber, transactionDate: today, notes: reason },
      original.id,
    );
    // The database takes the payment off this claim, so a replacement claim can use it.
    if (original.frontDeskPaymentId) {
      await audit(tx, session, "UPDATE", "FrontDeskPayment", original.frontDeskPaymentId, {
        before: { superbillId: id },
        after: { superbillId: null },
      });
    }
  });
}
