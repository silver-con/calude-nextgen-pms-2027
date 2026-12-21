// Patient directory, registration, chart and edits. Every query is limited to
// the session's organization, and every PHI view or change is audited.
import "server-only";
import type { InsurancePriority, Prisma } from "@/app/generated/prisma/client";
import type { PatientChoice } from "./appointment-format";
import { recordAuditLog } from "./audit";
import { ForbiddenError, getEffectivePermissions, requirePermission, type Session, UnauthorizedError } from "./auth";
import { decryptPhi, encryptPhi } from "./encryption";
import { formatAge, formatDate, todayIn, toIsoDate } from "./patient-format";
import { EDITABLE_PRIORITIES, type FormValues, type InsuranceInput, type PatientInput } from "./patient-input";
import { type DbClient, prisma } from "./prisma";

export const VIEW_PATIENTS = "patient.view";
export const EDIT_PATIENTS = "patient.edit";
/** Staff with this permission can be chosen as a primary provider. */
const PRESCRIBE = "rx.prescribe";
export const PATIENT_PAGE_SIZE = 25;

const UUID_PATTERN = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const RESOURCE = "Patient";
/** Stands in for the SSN in audit entries. The SSN itself is never logged. */
const SSN_ON_FILE = "on file";
const SSN_REPLACED = "on file (replaced)";

/** A rejected request whose message is safe to show to the user. */
export class PatientInputError extends Error {
  readonly name = "PatientInputError";
  constructor(
    message: string,
    readonly field = "form",
  ) {
    super(message);
  }
}

function ssnContext(organizationId: string) {
  return `Patient.ssnLast4:${organizationId}`;
}

/** The session and its permissions if it has `permission`, otherwise null. */
export async function getPatientAccess(permission: string) {
  try {
    return await requirePermission(permission);
  } catch (error) {
    if (error instanceof ForbiddenError || error instanceof UnauthorizedError) return null;
    throw error;
  }
}

export async function getOrganizationTimezone(organizationId: string) {
  const { timezone } = await prisma.organization.findUniqueOrThrow({
    where: { id: organizationId },
    select: { timezone: true },
  });
  return timezone;
}

// ─── Directory ──────────────────────────────────────────────

export type DirectoryQuery = { q: string; status: "active" | "inactive"; page: number };

export function parseDirectoryQuery(query: Record<string, string | string[] | undefined>): DirectoryQuery {
  const { q, status, page } = query;
  return {
    q: typeof q === "string" ? q.trim().slice(0, 100) : "",
    status: status === "inactive" ? "inactive" : "active",
    page: typeof page === "string" && /^[1-9]\d{0,8}$/.test(page) ? Number(page) : 1,
  };
}

type SearchTerm =
  | { kind: "none" }
  | { kind: "mrn"; mrn: string }
  | { kind: "dob"; date: Date }
  | { kind: "phone"; digits: string }
  | { kind: "name"; last?: string; first?: string; terms: string[] };

function validDate(year: number, month: number, day: number): Date | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? date : null;
}

/** Works out whether the search is an MRN, a date of birth, a phone number or a name. */
function classifySearch(q: string): SearchTerm {
  if (!q) return { kind: "none" };

  const mrn = q.match(/^(?:mrn[\s-]*)?(\d{1,9})$/i);
  if (mrn && (q.toLowerCase().startsWith("mrn") || mrn[1].length <= 6)) {
    return { kind: "mrn", mrn: `MRN-${mrn[1].padStart(6, "0")}` };
  }

  const us = q.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  const iso = q.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (us || iso) {
    const date = us ? validDate(+us[3], +us[1], +us[2]) : validDate(+iso![1], +iso![2], +iso![3]);
    return date ? { kind: "dob", date } : { kind: "none" };
  }

  if (/^[\d\s().+-]+$/.test(q)) {
    const digits = q.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
    if (digits.length >= 7) return { kind: "phone", digits };
  }

  const comma = q.indexOf(",");
  if (comma >= 0) {
    const last = q.slice(0, comma).trim();
    const first = q.slice(comma + 1).trim();
    return { kind: "name", last: last || undefined, first: first || undefined, terms: [] };
  }
  return { kind: "name", terms: q.split(/\s+/).filter(Boolean).slice(0, 4) };
}

const startsWith = (value: string) => ({ startsWith: value, mode: "insensitive" as const });

async function searchWhere(organizationId: string, query: DirectoryQuery): Promise<Prisma.PatientWhereInput> {
  const where: Prisma.PatientWhereInput = {
    organizationId,
    deletedAt: null,
    isActive: query.status === "active",
  };
  const term = classifySearch(query.q);

  switch (term.kind) {
    case "none":
      return where;
    case "mrn":
      return { ...where, mrn: term.mrn };
    case "dob":
      return { ...where, dateOfBirth: term.date };
    case "phone": {
      // Phones may be stored in any format, so compare digits only.
      const rows = await prisma.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "Patient"
        WHERE "organizationId" = ${organizationId}::uuid
          AND "deletedAt" IS NULL
          AND (regexp_replace(coalesce("phoneMobile", ''), '\\D', '', 'g') LIKE ${`%${term.digits}%`}
            OR regexp_replace(coalesce("phoneHome", ''), '\\D', '', 'g') LIKE ${`%${term.digits}%`})
        LIMIT 500`;
      return { ...where, id: { in: rows.map((row) => row.id) } };
    }
    case "name": {
      const conditions: Prisma.PatientWhereInput[] = [];
      if (term.last) conditions.push({ lastName: startsWith(term.last) });
      if (term.first) {
        conditions.push({ OR: [{ firstName: startsWith(term.first) }, { preferredName: startsWith(term.first) }] });
      }
      for (const value of term.terms) {
        conditions.push({
          OR: [
            { firstName: startsWith(value) },
            { lastName: startsWith(value) },
            { preferredName: startsWith(value) },
            { middleName: startsWith(value) },
          ],
        });
      }
      return { ...where, AND: conditions };
    }
  }
}

/** One page of patients, by last name. A page past the end returns the last page. */
export async function searchPatients(session: Session, query: DirectoryQuery) {
  const { organizationId } = session;
  const where = await searchWhere(organizationId, query);
  const [total, timezone] = await Promise.all([
    prisma.patient.count({ where }),
    getOrganizationTimezone(organizationId),
  ]);

  const pageCount = Math.max(1, Math.ceil(total / PATIENT_PAGE_SIZE));
  const page = Math.min(query.page, pageCount);
  const patients = await prisma.patient.findMany({
    where,
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }, { id: "asc" }],
    skip: (page - 1) * PATIENT_PAGE_SIZE,
    take: PATIENT_PAGE_SIZE,
    select: {
      id: true,
      mrn: true,
      firstName: true,
      middleName: true,
      lastName: true,
      preferredName: true,
      dateOfBirth: true,
      administrativeSex: true,
      phoneMobile: true,
      phoneHome: true,
      primaryProvider: { select: { firstName: true, lastName: true } },
      insurances: {
        where: { organizationId, priority: "PRIMARY", isActive: true, deletedAt: null },
        select: { payerName: true, coverageType: true },
        take: 1,
      },
    },
  });
  return { patients, total, page, pageCount, timezone };
}

/** Up to 8 active patients for the booking form. Uses the directory's search rules. */
export async function findPatientChoices(session: Session, text: string): Promise<PatientChoice[]> {
  const { organizationId } = session;
  const q = text.trim().slice(0, 100);
  if (q.length < 2) return [];
  const [where, timezone] = await Promise.all([
    searchWhere(organizationId, { q, status: "active", page: 1 }),
    getOrganizationTimezone(organizationId),
  ]);
  const patients = await prisma.patient.findMany({
    where,
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }, { id: "asc" }],
    take: 8,
    select: { id: true, mrn: true, firstName: true, lastName: true, dateOfBirth: true },
  });
  const today = todayIn(timezone);
  return patients.map(({ id, mrn, firstName, lastName, dateOfBirth }) => ({
    id,
    mrn,
    name: `${firstName} ${lastName}`,
    dob: formatDate(dateOfBirth),
    age: formatAge(dateOfBirth, today),
  }));
}

// ─── Providers ──────────────────────────────────────────────

function providerWhere(organizationId: string): Prisma.UserWhereInput {
  const prescribe = { organizationId, permission: { key: PRESCRIBE } };
  return {
    organizationId,
    isActive: true,
    deletedAt: null,
    OR: [
      {
        role: { deletedAt: null, permissions: { some: prescribe } },
        permissionOverrides: { none: { ...prescribe, effect: "REVOKE" } },
      },
      { permissionOverrides: { some: { ...prescribe, effect: "GRANT" } } },
    ],
  };
}

/** Staff who can be a primary provider, plus `keepId` (the current one) if given. */
export async function listProviders(organizationId: string, keepId?: string | null) {
  const users = await prisma.user.findMany({
    where: keepId ? { OR: [providerWhere(organizationId), { organizationId, id: keepId }] } : providerWhere(organizationId),
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }, { id: "asc" }],
    select: { id: true, firstName: true, lastName: true },
  });
  return users.map(({ id, firstName, lastName }) => ({ id, name: `${firstName} ${lastName}` }));
}

async function checkProvider(db: DbClient, organizationId: string, providerId: string | null, currentId?: string | null) {
  if (!providerId || providerId === currentId) return;
  const provider = await db.user.findFirst({
    where: { ...providerWhere(organizationId), id: providerId },
    select: { id: true },
  });
  if (!provider) throw new PatientInputError("Choose a provider from the list.", "primaryProviderId");
}

async function checkCanEdit(db: DbClient, session: Session) {
  const permissions = await getEffectivePermissions(session.userId, session.organizationId, db);
  if (!permissions.has(EDIT_PATIENTS)) throw new ForbiddenError(EDIT_PATIENTS);
}

// ─── Audit snapshots ────────────────────────────────────────

type Json = Prisma.InputJsonValue | null;

const isoOrNull = (date: Date | null) => (date ? toIsoDate(date) : null);

function insuranceSnapshot(insurance: Omit<InsuranceInput, "priority"> | null): Json {
  if (!insurance) return null;
  return {
    coverageType: insurance.coverageType,
    payerName: insurance.payerName,
    payerId: insurance.payerId,
    planName: insurance.planName,
    memberId: insurance.memberId,
    groupNumber: insurance.groupNumber,
    relationshipToPatient: insurance.relationshipToPatient,
    policyHolderName: insurance.policyHolderName,
    policyHolderDob: isoOrNull(insurance.policyHolderDob),
    effectiveDate: isoOrNull(insurance.effectiveDate),
    terminationDate: isoOrNull(insurance.terminationDate),
  };
}

type PatientFields = Omit<PatientInput, "ssnLast4" | "insurances">;

/** Everything the form can change, as audit JSON. The SSN is only "on file" or null. */
function patientSnapshot(
  patient: PatientFields,
  ssn: string | null,
  insurances: Partial<Record<InsurancePriority, Omit<InsuranceInput, "priority">>>,
): Record<string, Json> {
  return {
    isActive: patient.isActive,
    firstName: patient.firstName,
    middleName: patient.middleName,
    lastName: patient.lastName,
    preferredName: patient.preferredName,
    dateOfBirth: toIsoDate(patient.dateOfBirth),
    administrativeSex: patient.administrativeSex,
    genderIdentity: patient.genderIdentity,
    preferredLanguage: patient.preferredLanguage,
    ssnLast4: ssn,
    email: patient.email,
    phoneMobile: patient.phoneMobile,
    phoneHome: patient.phoneHome,
    preferredContactMethod: patient.preferredContactMethod,
    addressLine1: patient.addressLine1,
    addressLine2: patient.addressLine2,
    city: patient.city,
    state: patient.state,
    postalCode: patient.postalCode,
    primaryProviderId: patient.primaryProviderId,
    preferredPharmacyName: patient.preferredPharmacyName,
    preferredPharmacyNcpdpId: patient.preferredPharmacyNcpdpId,
    preferredPharmacyPhone: patient.preferredPharmacyPhone,
    preferredPharmacyAddress: patient.preferredPharmacyAddress,
    emergencyContactName: patient.emergencyContactName,
    emergencyContactRelationship: patient.emergencyContactRelationship,
    emergencyContactPhone: patient.emergencyContactPhone,
    ...Object.fromEntries(
      EDITABLE_PRIORITIES.map((priority) => [`insurance.${priority}`, insuranceSnapshot(insurances[priority] ?? null)]),
    ),
  };
}

function inputToFields(input: PatientInput): PatientFields {
  const fields: Partial<PatientInput> = { ...input };
  delete fields.ssnLast4;
  delete fields.insurances;
  return fields as PatientFields;
}

function insurancesByPriority(insurances: InsuranceInput[]) {
  return Object.fromEntries(insurances.map(({ priority, ...rest }) => [priority, rest])) as Partial<
    Record<InsurancePriority, Omit<InsuranceInput, "priority">>
  >;
}

function insuranceData({ priority, ...insurance }: InsuranceInput) {
  return { priority, ...insurance };
}

// ─── Registration ───────────────────────────────────────────

/**
 * Registers a patient. The next MRN, the patient, their policies and the
 * CREATE audit entry are saved together or not at all. Returns the new id.
 */
export async function createPatient(session: Session, input: PatientInput): Promise<string> {
  const { organizationId } = session;

  return prisma.$transaction(async (tx) => {
    await checkCanEdit(tx, session);
    await checkProvider(tx, organizationId, input.primaryProviderId);

    // Locks this organization's counter row until the transaction ends, so
    // concurrent registrations get consecutive MRNs with no duplicates.
    const [{ lastValue }] = await tx.$queryRaw<{ lastValue: number }[]>`
      INSERT INTO "OrganizationSequence" ("organizationId", "key", "lastValue", "updatedAt")
      VALUES (${organizationId}::uuid, 'MRN', 101, now())
      ON CONFLICT ("organizationId", "key")
      DO UPDATE SET "lastValue" = "OrganizationSequence"."lastValue" + 1, "updatedAt" = now()
      RETURNING "lastValue"`;
    const mrn = `MRN-${String(lastValue).padStart(6, "0")}`;

    const patient = await tx.patient.create({
      data: {
        ...inputToFields(input),
        organizationId,
        mrn,
        ssnLast4Encrypted: input.ssnLast4 ? encryptPhi(input.ssnLast4, ssnContext(organizationId)) : null,
        // organizationId comes from the patient through the composite FK.
        insurances: { create: input.insurances.map(insuranceData) },
      },
      select: { id: true },
    });

    await recordAuditLog(
      {
        action: "CREATE",
        resourceType: RESOURCE,
        resourceId: patient.id,
        changes: {
          before: null,
          after: {
            mrn,
            ...patientSnapshot(
              inputToFields(input),
              input.ssnLast4 ? SSN_ON_FILE : null,
              insurancesByPriority(input.insurances),
            ),
          },
        },
      },
      { db: tx, session },
    );
    return patient.id;
  });
}

// ─── Chart ──────────────────────────────────────────────────

const chartSelect = {
  id: true,
  mrn: true,
  isActive: true,
  firstName: true,
  middleName: true,
  lastName: true,
  preferredName: true,
  dateOfBirth: true,
  administrativeSex: true,
  genderIdentity: true,
  preferredLanguage: true,
  ssnLast4Encrypted: true,
  email: true,
  phoneMobile: true,
  phoneHome: true,
  preferredContactMethod: true,
  addressLine1: true,
  addressLine2: true,
  city: true,
  state: true,
  postalCode: true,
  primaryProviderId: true,
  preferredPharmacyName: true,
  preferredPharmacyNcpdpId: true,
  preferredPharmacyPhone: true,
  preferredPharmacyAddress: true,
  emergencyContactName: true,
  emergencyContactRelationship: true,
  emergencyContactPhone: true,
  createdAt: true,
  updatedAt: true,
  primaryProvider: { select: { firstName: true, lastName: true } },
} satisfies Prisma.PatientSelect;

const insuranceSelect = {
  id: true,
  priority: true,
  coverageType: true,
  payerName: true,
  payerId: true,
  planName: true,
  memberId: true,
  groupNumber: true,
  policyHolderName: true,
  policyHolderDob: true,
  relationshipToPatient: true,
  effectiveDate: true,
  terminationDate: true,
} satisfies Prisma.PatientInsuranceSelect;

async function loadPatient(db: DbClient, organizationId: string, patientId: string) {
  if (!UUID_PATTERN.test(patientId)) return null;
  return db.patient.findFirst({
    where: { id: patientId, organizationId, deletedAt: null },
    select: {
      ...chartSelect,
      insurances: {
        where: { organizationId, isActive: true, deletedAt: null },
        orderBy: [{ priority: "asc" }, { id: "asc" }],
        select: insuranceSelect,
      },
      // For the clinical alert strip on every chart tab.
      nkdaRecordedAt: true,
      allergies: {
        where: { organizationId, status: "ACTIVE", deletedAt: null },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: { id: true, allergenType: true, substanceName: true, reaction: true, severity: true },
      },
    },
  });
}

/** Removes the ciphertext: pages only need to know whether an SSN is on file. */
function withoutSsn<T extends { ssnLast4Encrypted: string | null }>({ ssnLast4Encrypted, ...patient }: T) {
  return { ...patient, hasSsn: ssnLast4Encrypted !== null };
}

/**
 * Loads a chart and records the HIPAA VIEW entry. Null if not in this
 * organization. `viewResource` names the chart section that was opened, e.g.
 * "PatientClinicalProfile"; the Face Sheet is recorded as "Patient". Pass
 * `viewResourceId` when the thing opened has its own id, e.g. an Encounter. The
 * caller must already have checked that it belongs to this patient.
 */
export async function getPatientChart(
  session: Session,
  patientId: string,
  viewResource = RESOURCE,
  viewResourceId?: string,
) {
  const patient = await loadPatient(prisma, session.organizationId, patientId);
  if (!patient) return null;

  await recordAuditLog({ action: "VIEW", resourceType: viewResource, resourceId: viewResourceId ?? patient.id }, { session });
  return withoutSsn(patient);
}

export type PatientChart = NonNullable<Awaited<ReturnType<typeof getPatientChart>>>;

// ─── Edit ───────────────────────────────────────────────────

const optional = (value: string | null) => value ?? "";
const optionalDate = (value: Date | null) => (value ? toIsoDate(value) : "");

/** The form's starting values for an existing patient. The SSN is never sent to the browser. */
function toFormValues(patient: PatientChart): FormValues {
  const values: FormValues = {
    updatedAt: patient.updatedAt.toISOString(),
    isActive: patient.isActive ? "on" : "",
    firstName: patient.firstName,
    middleName: optional(patient.middleName),
    lastName: patient.lastName,
    preferredName: optional(patient.preferredName),
    dateOfBirth: toIsoDate(patient.dateOfBirth),
    administrativeSex: patient.administrativeSex,
    genderIdentity: optional(patient.genderIdentity),
    preferredLanguage: optional(patient.preferredLanguage),
    email: optional(patient.email),
    phoneMobile: optional(patient.phoneMobile),
    phoneHome: optional(patient.phoneHome),
    preferredContactMethod: optional(patient.preferredContactMethod),
    addressLine1: optional(patient.addressLine1),
    addressLine2: optional(patient.addressLine2),
    city: optional(patient.city),
    state: optional(patient.state),
    postalCode: optional(patient.postalCode),
    primaryProviderId: optional(patient.primaryProviderId),
    preferredPharmacyName: optional(patient.preferredPharmacyName),
    preferredPharmacyNcpdpId: optional(patient.preferredPharmacyNcpdpId),
    preferredPharmacyPhone: optional(patient.preferredPharmacyPhone),
    preferredPharmacyAddress: optional(patient.preferredPharmacyAddress),
    emergencyContactName: optional(patient.emergencyContactName),
    emergencyContactRelationship: optional(patient.emergencyContactRelationship),
    emergencyContactPhone: optional(patient.emergencyContactPhone),
  };
  for (const insurance of patient.insurances) {
    if (insurance.priority === "TERTIARY") continue;
    const prefix = insurance.priority;
    if (prefix === "SECONDARY") values["SECONDARY.enabled"] = "on";
    Object.assign(values, {
      [`${prefix}.coverageType`]: insurance.coverageType,
      [`${prefix}.payerName`]: insurance.payerName,
      [`${prefix}.payerId`]: optional(insurance.payerId),
      [`${prefix}.planName`]: optional(insurance.planName),
      [`${prefix}.memberId`]: optional(insurance.memberId),
      [`${prefix}.groupNumber`]: optional(insurance.groupNumber),
      [`${prefix}.relationshipToPatient`]: insurance.relationshipToPatient,
      [`${prefix}.policyHolderName`]: optional(insurance.policyHolderName),
      [`${prefix}.policyHolderDob`]: optionalDate(insurance.policyHolderDob),
      [`${prefix}.effectiveDate`]: optionalDate(insurance.effectiveDate),
      [`${prefix}.terminationDate`]: optionalDate(insurance.terminationDate),
    });
  }
  return values;
}

/** Loads a patient for the edit form and records a VIEW entry (the form shows PHI). */
export async function getPatientForEdit(session: Session, patientId: string) {
  const patient = await loadPatient(prisma, session.organizationId, patientId);
  if (!patient) return null;

  await recordAuditLog({ action: "VIEW", resourceType: RESOURCE, resourceId: patient.id }, { session });
  const chart = withoutSsn(patient);
  return { patient: chart, values: toFormValues(chart) };
}

function recordToInsurance(record: Prisma.PatientInsuranceGetPayload<{ select: typeof insuranceSelect }>) {
  const insurance: Partial<typeof record> = { ...record };
  delete insurance.id;
  delete insurance.priority;
  return insurance as Omit<InsuranceInput, "priority">;
}

/**
 * Saves an edit. Rejects it if the patient changed after `expectedUpdatedAt`.
 * The UPDATE audit entry holds only the fields that changed. A policy whose
 * type, payer or member ID changed is kept as history and a new one is added.
 */
export async function updatePatient(
  session: Session,
  patientId: string,
  input: PatientInput,
  expectedUpdatedAt: string,
): Promise<void> {
  const { organizationId } = session;
  if (!UUID_PATTERN.test(patientId)) throw new PatientInputError("Patient not found.");

  await prisma.$transaction(async (tx) => {
    // Edits to one patient run one at a time, so "before" values stay accurate.
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "Patient"
      WHERE "organizationId" = ${organizationId}::uuid AND "id" = ${patientId}::uuid AND "deletedAt" IS NULL
      FOR UPDATE`;
    if (locked.length === 0) throw new PatientInputError("Patient not found.");

    await checkCanEdit(tx, session);
    const current = await loadPatient(tx, organizationId, patientId);
    if (!current) throw new PatientInputError("Patient not found.");
    if (current.updatedAt.toISOString() !== expectedUpdatedAt) {
      throw new PatientInputError(
        "Someone else saved changes to this patient after you opened the form. Reload the page to see them, then make your changes again.",
      );
    }
    await checkProvider(tx, organizationId, input.primaryProviderId, current.primaryProviderId);

    const currentPolicies = new Map(current.insurances.map((policy) => [policy.priority, policy]));
    const beforeSsn = current.ssnLast4Encrypted ? SSN_ON_FILE : null;
    const afterSsn =
      input.ssnLast4 === undefined ? beforeSsn : input.ssnLast4 === null ? null : beforeSsn ? SSN_REPLACED : SSN_ON_FILE;

    const before = patientSnapshot(
      current,
      beforeSsn,
      Object.fromEntries([...currentPolicies].map(([priority, policy]) => [priority, recordToInsurance(policy)])),
    );
    const after = patientSnapshot(inputToFields(input), afterSsn, insurancesByPriority(input.insurances));
    const changedKeys = Object.keys(after).filter((key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]));
    if (changedKeys.length === 0) return; // Nothing to save.

    await tx.patient.update({
      where: { organizationId_id: { organizationId, id: patientId } },
      data: {
        ...inputToFields(input),
        ...(input.ssnLast4 !== undefined && {
          ssnLast4Encrypted: input.ssnLast4 ? encryptPhi(input.ssnLast4, ssnContext(organizationId)) : null,
        }),
      },
    });

    for (const priority of EDITABLE_PRIORITIES) {
      if (!changedKeys.includes(`insurance.${priority}`)) continue;
      const existing = currentPolicies.get(priority);
      const wanted = input.insurances.find((insurance) => insurance.priority === priority);
      const replaces =
        existing &&
        wanted &&
        (existing.coverageType !== wanted.coverageType ||
          existing.payerName !== wanted.payerName ||
          existing.memberId !== wanted.memberId);

      if (existing && (!wanted || replaces)) {
        // Kept as history. Deactivate first: only one active policy per priority.
        await tx.patientInsurance.update({
          where: { organizationId_id: { organizationId, id: existing.id } },
          data: { isActive: false },
        });
      }
      if (wanted && (!existing || replaces)) {
        await tx.patientInsurance.create({ data: { ...insuranceData(wanted), organizationId, patientId } });
      } else if (wanted && existing) {
        await tx.patientInsurance.update({
          where: { organizationId_id: { organizationId, id: existing.id } },
          data: insuranceData(wanted),
        });
      }
    }

    await recordAuditLog(
      {
        action: "UPDATE",
        resourceType: RESOURCE,
        resourceId: patientId,
        changes: {
          before: Object.fromEntries(changedKeys.map((key) => [key, before[key]])),
          after: Object.fromEntries(changedKeys.map((key) => [key, after[key]])),
        },
      },
      { db: tx, session },
    );
  });
}

// ─── SSN reveal ─────────────────────────────────────────────

/** Decrypts the SSN last 4 and records the reveal. The audit entry is written first. */
export async function revealSsnLast4(session: Session, patientId: string): Promise<string> {
  const { organizationId } = session;
  if (!UUID_PATTERN.test(patientId)) throw new PatientInputError("Patient not found.");

  const patient = await prisma.patient.findFirst({
    where: { id: patientId, organizationId, deletedAt: null },
    select: { id: true, ssnLast4Encrypted: true },
  });
  if (!patient) throw new PatientInputError("Patient not found.");
  if (!patient.ssnLast4Encrypted) throw new PatientInputError("No SSN is on file for this patient.");

  const last4 = decryptPhi(patient.ssnLast4Encrypted, ssnContext(organizationId));
  await recordAuditLog(
    {
      action: "VIEW",
      resourceType: RESOURCE,
      resourceId: patient.id,
      changes: { before: null, after: { revealedField: "ssnLast4" } },
    },
    { session },
  );
  return last4;
}
