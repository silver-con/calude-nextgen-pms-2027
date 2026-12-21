// Prior authorizations. Every query is limited to the session's organization
// and to one patient. Every change is saved in one transaction with its
// AuditLog row. The database enforces the order of statuses.
import "server-only";
import type { Prisma } from "@/app/generated/prisma/client";
import type { PriorAuthorizationStatus } from "@/app/generated/prisma/enums";
import type { Session } from "./auth";
import { audit, ClinicalInputError, diff } from "./clinical";
import { dateFromIso } from "./clinical-input";
import { type PriorAuthItem, type PriorAuthOptions, unitBlock } from "./document-format";
import type { ApprovalEditInput, ApprovalInput, DenialInput, PriorAuthInput, SubmissionInput } from "./document-input";
import { STALE_MESSAGE, type Tx, withDocumentLock } from "./documents";
import { COVERAGE_LABELS, PRIORITY_LABELS, toIsoDate } from "./patient-format";
import { listProviders, type PatientChart } from "./patients";
import { prisma } from "./prisma";

const AUTH = "PriorAuthorization";
const WRONG_STATUS = "This step isn't available for the request's current status.";

const personName = (user: { firstName: string; lastName: string }) => `${user.firstName} ${user.lastName}`;
const isoDateOrNull = (date: Date | null) => date && toIsoDate(date);

// ─── Loading ────────────────────────────────────────────────

const authSelect = {
  id: true,
  status: true,
  patientInsuranceId: true,
  orderingProvider: { select: { id: true, firstName: true, lastName: true } },
  serviceDescription: true,
  cptCodes: true,
  icd10Codes: true,
  payerNameSnapshot: true,
  authNumber: true,
  referenceNumber: true,
  submittedAt: true,
  decisionDate: true,
  effectiveDate: true,
  expirationDate: true,
  approvedUnits: true,
  usedUnits: true,
  denialReason: true,
  notes: true,
  createdBy: { select: { firstName: true, lastName: true } },
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.PriorAuthorizationSelect;

type AuthRow = Prisma.PriorAuthorizationGetPayload<{ select: typeof authSelect }>;

const toItem = ({ payerNameSnapshot, ...row }: AuthRow): PriorAuthItem => ({
  ...row,
  payerName: payerNameSnapshot,
  orderingProvider: { id: row.orderingProvider.id, name: personName(row.orderingProvider) },
  submittedAt: row.submittedAt?.toISOString() ?? null,
  decisionDate: isoDateOrNull(row.decisionDate),
  effectiveDate: isoDateOrNull(row.effectiveDate),
  expirationDate: isoDateOrNull(row.expirationDate),
  createdBy: personName(row.createdBy),
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
});

export async function listPriorAuths(organizationId: string, patientId: string): Promise<PriorAuthItem[]> {
  const rows = await prisma.priorAuthorization.findMany({
    where: { organizationId, patientId, deletedAt: null },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: authSelect,
  });
  return rows.map(toItem);
}

export async function loadPriorAuthOptions(session: Session, patient: PatientChart): Promise<PriorAuthOptions> {
  const { organizationId, userId } = session;
  const [providers, suggestions] = await Promise.all([
    listProviders(organizationId),
    prisma.patientProblem.findMany({
      where: { organizationId, patientId: patient.id, deletedAt: null, status: { in: ["ACTIVE", "CHRONIC"] } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { icd10Code: true, description: true },
    }),
  ]);
  const defaultProviderId = [patient.primaryProviderId, userId].find((id) => providers.some((provider) => provider.id === id));
  return {
    providers,
    defaultProviderId: defaultProviderId ?? "",
    policies: patient.insurances
      .filter(({ coverageType }) => coverageType !== "SELF_PAY")
      .map(({ id, priority, payerName, coverageType }) => ({
        id,
        label: `${PRIORITY_LABELS[priority]}: ${payerName} (${COVERAGE_LABELS[coverageType]})`,
      })),
    suggestions,
  };
}

// ─── Saving ─────────────────────────────────────────────────

async function loadRow(tx: Tx, organizationId: string, patientId: string, authId: string): Promise<AuthRow> {
  const row = await tx.priorAuthorization.findFirst({
    where: { id: authId, organizationId, patientId, deletedAt: null },
    select: authSelect,
  });
  if (!row) throw new ClinicalInputError("Prior authorization not found.");
  return row;
}

async function checkProvider(tx: Tx, organizationId: string, providerId: string, currentId?: string) {
  if (providerId === currentId) return;
  const providers = await listProviders(organizationId);
  if (!providers.some(({ id }) => id === providerId)) {
    throw new ClinicalInputError("Choose a provider from the list.", "orderingProviderId");
  }
}

/** Copies the payer's name from the chosen policy, or takes the typed one. */
async function resolvePayer(
  tx: Tx,
  organizationId: string,
  patientId: string,
  input: PriorAuthInput,
  current?: PriorAuthItem,
): Promise<string> {
  if (!input.patientInsuranceId) return input.payerName ?? "";
  if (input.patientInsuranceId === current?.patientInsuranceId) return current.payerName;
  const policy = await tx.patientInsurance.findFirst({
    where: { id: input.patientInsuranceId, organizationId, patientId, isActive: true, deletedAt: null, coverageType: { not: "SELF_PAY" } },
    select: { payerName: true },
  });
  if (!policy) throw new ClinicalInputError("Choose a policy from the list.", "patientInsuranceId");
  return policy.payerName;
}

const authColumns = (input: PriorAuthInput, payerNameSnapshot: string) => ({
  orderingProviderId: input.orderingProviderId,
  patientInsuranceId: input.patientInsuranceId,
  payerNameSnapshot,
  serviceDescription: input.serviceDescription,
  cptCodes: input.cptCodes,
  icd10Codes: input.icd10Codes,
  notes: input.notes,
});

export async function createPriorAuth(session: Session, patientId: string, input: PriorAuthInput): Promise<PriorAuthItem> {
  const { organizationId, userId } = session;
  return withDocumentLock(session, patientId, "canManageAuths", async (tx) => {
    await checkProvider(tx, organizationId, input.orderingProviderId);
    const data = authColumns(input, await resolvePayer(tx, organizationId, patientId, input));
    const { id } = await tx.priorAuthorization.create({
      data: { ...data, organizationId, patientId, createdByUserId: userId },
      select: { id: true },
    });
    await audit(tx, session, "CREATE", AUTH, id, { before: null, after: { patientId, ...data, status: "DRAFT" } });
    return toItem(await loadRow(tx, organizationId, patientId, id));
  });
}

type AuthRef = { patientId: string; authId: string; updatedAt: string };

/** Column values as plain data: dates are YYYY-MM-DD, submittedAt is an ISO time. */
type AuthFields = Partial<
  Pick<
    PriorAuthItem,
    | "status"
    | "patientInsuranceId"
    | "serviceDescription"
    | "cptCodes"
    | "icd10Codes"
    | "authNumber"
    | "referenceNumber"
    | "submittedAt"
    | "decisionDate"
    | "effectiveDate"
    | "expirationDate"
    | "approvedUnits"
    | "usedUnits"
    | "denialReason"
    | "notes"
  > & { orderingProviderId: string; payerNameSnapshot: string }
>;

/** Checks the version the user saw, applies one or more updates in order, and audits each. */
async function changeAuth(
  session: Session,
  { patientId, authId, updatedAt }: AuthRef,
  plan: (current: PriorAuthItem, tx: Tx) => AuthFields[] | Promise<AuthFields[]>,
): Promise<PriorAuthItem> {
  const { organizationId } = session;
  return withDocumentLock(session, patientId, "canManageAuths", async (tx) => {
    let current = toItem(await loadRow(tx, organizationId, patientId, authId));
    if (current.updatedAt !== updatedAt) throw new ClinicalInputError(STALE_MESSAGE);
    for (const fields of await plan(current, tx)) {
      const { orderingProvider, payerName, ...columns } = current;
      const before = { ...columns, orderingProviderId: orderingProvider.id, payerNameSnapshot: payerName };
      const { keys, changes } = diff(before, fields);
      if (keys.length === 0) continue;
      const { submittedAt, decisionDate, effectiveDate, expirationDate, ...rest } = fields;
      const day = (value: string | null | undefined) => (value ? dateFromIso(value) : value);
      await tx.priorAuthorization.update({
        where: { organizationId_id: { organizationId, id: authId } },
        data: {
          ...rest,
          submittedAt: submittedAt ? new Date(submittedAt) : submittedAt,
          decisionDate: day(decisionDate),
          effectiveDate: day(effectiveDate),
          expirationDate: day(expirationDate),
        },
      });
      await audit(tx, session, "UPDATE", AUTH, authId, changes);
      current = toItem(await loadRow(tx, organizationId, patientId, authId));
    }
    return current;
  });
}

function requireStatus(current: PriorAuthItem, ...allowed: PriorAuthorizationStatus[]) {
  if (!allowed.includes(current.status)) throw new ClinicalInputError(WRONG_STATUS);
}

export async function savePriorAuthDraft(session: Session, ref: AuthRef, input: PriorAuthInput): Promise<PriorAuthItem> {
  return changeAuth(session, ref, async (current, tx) => {
    requireStatus(current, "DRAFT");
    await checkProvider(tx, session.organizationId, input.orderingProviderId, current.orderingProvider.id);
    return [authColumns(input, await resolvePayer(tx, session.organizationId, ref.patientId, input, current))];
  });
}

/**
 * First submission, an answer to the payer's question, or an appeal.
 * `submittedAt` is always the latest submission; earlier ones are in the audit
 * log. An appeal keeps the denial reason until the next decision.
 */
export async function submitPriorAuth(
  session: Session,
  ref: AuthRef,
  from: "DRAFT" | "PENDING_INFO" | "DENIED",
  input: SubmissionInput,
): Promise<PriorAuthItem> {
  return changeAuth(session, ref, (current) => {
    requireStatus(current, from);
    return [{ ...input, status: "SUBMITTED", submittedAt: new Date().toISOString(), decisionDate: null }];
  });
}

export async function requestInfo(session: Session, ref: AuthRef, input: SubmissionInput): Promise<PriorAuthItem> {
  return changeAuth(session, ref, (current) => {
    requireStatus(current, "SUBMITTED");
    return [{ ...input, status: "PENDING_INFO" }];
  });
}

/** The database allows a decision only from SUBMITTED, so PENDING_INFO goes through it. */
function decide(current: PriorAuthItem, decision: AuthFields): AuthFields[] {
  requireStatus(current, "SUBMITTED", "PENDING_INFO");
  return current.status === "PENDING_INFO" ? [{ status: "SUBMITTED" }, decision] : [decision];
}

export async function approvePriorAuth(session: Session, ref: AuthRef, input: ApprovalInput): Promise<PriorAuthItem> {
  return changeAuth(session, ref, (current) => decide(current, { ...input, status: "APPROVED", denialReason: null }));
}

export async function denyPriorAuth(session: Session, ref: AuthRef, input: DenialInput): Promise<PriorAuthItem> {
  return changeAuth(session, ref, (current) => decide(current, { ...input, status: "DENIED" }));
}

/** Corrects or extends an approval. `today` is the clinic's date. */
export async function editApproval(
  session: Session,
  ref: AuthRef,
  input: ApprovalEditInput,
  today: string,
): Promise<PriorAuthItem> {
  return changeAuth(session, ref, (current) => {
    requireStatus(current, "APPROVED", "EXPIRED");
    const extended = current.status === "EXPIRED" && input.expirationDate >= today;
    return [extended ? { ...input, status: "APPROVED" } : input];
  });
}

export async function addUsedUnit(session: Session, ref: AuthRef, today: string): Promise<PriorAuthItem> {
  return changeAuth(session, ref, (current) => {
    const blocked = unitBlock(current, today);
    if (blocked) throw new ClinicalInputError(blocked);
    return [{ usedUnits: current.usedUnits + 1 }];
  });
}

