// Clinical Profile: allergies and NKDA, problem list, medications and vitals.
// Every query is limited to the session's organization. Every change is saved
// in one transaction with its AuditLog row (CREATE, or UPDATE with only the
// changed fields' before and after values). The page VIEW is recorded by
// getPatientChart.
import "server-only";
import { Prisma } from "@/app/generated/prisma/client";
import type { AllergyStatus, MedicationStatus, ProblemStatus } from "@/app/generated/prisma/enums";
import { recordAuditLog } from "./audit";
import { ForbiddenError, getEffectivePermissions, type Session } from "./auth";
import type {
  AllergyItem,
  AllergySection,
  ClinicalProfileData,
  MedicationItem,
  ProblemItem,
  VitalItem,
} from "./clinical-format";
import { type AllergyInput, dateFromIso, type MedicationInput, type ProblemInput, type VitalInput } from "./clinical-input";
import { toIsoDate } from "./patient-format";
import { type DbClient, prisma } from "./prisma";

/** Writing notes, lab orders and prescriptions. */
export const EDIT_CLINICAL = "soap.edit";
export const RECORD_CLINICAL = "clinical.record";
/** Either one allows changing the Clinical Profile. Viewing needs only patient.view. */
const PROFILE_EDITORS = [RECORD_CLINICAL, EDIT_CLINICAL];
export const canRecordClinical = (permissions: ReadonlySet<string>) =>
  PROFILE_EDITORS.some((key) => permissions.has(key));

const UUID_PATTERN = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const STALE_MESSAGE = "Someone else changed this item after the page loaded. Reload the page to see the latest version.";

/** A rejected request whose message is safe to show to the user. */
export class ClinicalInputError extends Error {
  readonly name = "ClinicalInputError";
  constructor(
    message: string,
    readonly field = "form",
  ) {
    super(message);
  }
}

type Json = Prisma.InputJsonValue | null;
type Tx = Prisma.TransactionClient;

const isoOrNull = (date: Date | null) => (date ? toIsoDate(date) : null);
const numberOrNull = (value: Prisma.Decimal | null) => (value === null ? null : value.toNumber());
const personName = (user: { firstName: string; lastName: string }) => `${user.firstName} ${user.lastName}`;

/** Only the keys whose values differ, as { before, after } for the audit log. */
export function diff(before: Record<string, Json>, after: Record<string, Json>) {
  const keys = Object.keys(after).filter((key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]));
  return {
    keys,
    changes: {
      before: Object.fromEntries(keys.map((key) => [key, before[key]])),
      after: Object.fromEntries(keys.map((key) => [key, after[key]])),
    },
  };
}

// ─── Loading ────────────────────────────────────────────────

async function loadAllergySection(db: DbClient, organizationId: string, patientId: string): Promise<AllergySection> {
  const [allergies, patient] = await Promise.all([
    db.patientAllergy.findMany({
      where: { organizationId, patientId, deletedAt: null },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: {
        id: true,
        allergenType: true,
        substanceName: true,
        reaction: true,
        severity: true,
        status: true,
        onsetDate: true,
        updatedAt: true,
      },
    }),
    db.patient.findFirst({
      where: { id: patientId, organizationId, deletedAt: null },
      select: { nkdaRecordedAt: true, nkdaRecordedBy: { select: { firstName: true, lastName: true } } },
    }),
  ]);
  return {
    allergies: allergies.map(
      (allergy): AllergyItem => ({
        ...allergy,
        onsetDate: isoOrNull(allergy.onsetDate),
        updatedAt: allergy.updatedAt.toISOString(),
      }),
    ),
    nkda:
      patient?.nkdaRecordedAt && patient.nkdaRecordedBy
        ? { recordedAt: patient.nkdaRecordedAt.toISOString(), recordedBy: personName(patient.nkdaRecordedBy) }
        : null,
  };
}

async function loadProblems(db: DbClient, organizationId: string, patientId: string): Promise<ProblemItem[]> {
  const problems = await db.patientProblem.findMany({
    where: { organizationId, patientId, deletedAt: null },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: {
      id: true,
      icd10Code: true,
      description: true,
      status: true,
      onsetDate: true,
      resolvedDate: true,
      notes: true,
      updatedAt: true,
    },
  });
  return problems.map((problem) => ({
    ...problem,
    onsetDate: isoOrNull(problem.onsetDate),
    resolvedDate: isoOrNull(problem.resolvedDate),
    updatedAt: problem.updatedAt.toISOString(),
  }));
}

async function loadMedications(db: DbClient, organizationId: string, patientId: string): Promise<MedicationItem[]> {
  const medications = await db.patientMedication.findMany({
    where: { organizationId, patientId, deletedAt: null },
    orderBy: [{ medicationName: "asc" }, { id: "asc" }],
    select: {
      id: true,
      medicationName: true,
      dosage: true,
      route: true,
      frequency: true,
      sig: true,
      status: true,
      startDate: true,
      endDate: true,
      prescribedByName: true,
      updatedAt: true,
    },
  });
  return medications.map((medication) => ({
    ...medication,
    startDate: isoOrNull(medication.startDate),
    endDate: isoOrNull(medication.endDate),
    updatedAt: medication.updatedAt.toISOString(),
  }));
}

async function loadVitals(db: DbClient, organizationId: string, patientId: string): Promise<VitalItem[]> {
  const vitals = await db.patientVital.findMany({
    where: { organizationId, patientId, deletedAt: null },
    orderBy: [{ recordedAt: "desc" }, { id: "desc" }],
    select: {
      id: true,
      recordedAt: true,
      recordedBy: { select: { firstName: true, lastName: true } },
      heightInches: true,
      weightLbs: true,
      bmi: true,
      bpSystolic: true,
      bpDiastolic: true,
      heartRate: true,
      respiratoryRate: true,
      tempFahrenheit: true,
      spo2Percent: true,
      painScore: true,
      notes: true,
    },
  });
  return vitals.map(({ recordedBy, ...vital }) => ({
    ...vital,
    recordedAt: vital.recordedAt.toISOString(),
    recordedBy: personName(recordedBy),
    heightInches: numberOrNull(vital.heightInches),
    weightLbs: numberOrNull(vital.weightLbs),
    bmi: numberOrNull(vital.bmi),
    tempFahrenheit: numberOrNull(vital.tempFahrenheit),
  }));
}

/**
 * All four sections for a patient the caller has already loaded (and audited)
 * with getPatientChart. Records no audit entry itself.
 */
export async function loadClinicalProfile(organizationId: string, patientId: string): Promise<ClinicalProfileData> {
  const [allergySection, problems, medications, vitals] = await Promise.all([
    loadAllergySection(prisma, organizationId, patientId),
    loadProblems(prisma, organizationId, patientId),
    loadMedications(prisma, organizationId, patientId),
    loadVitals(prisma, organizationId, patientId),
  ]);
  return { ...allergySection, problems, medications, vitals };
}

// ─── Saving ─────────────────────────────────────────────────

/**
 * Runs a clinical change in one transaction. Changes to one patient run one at
 * a time (the patient row is locked), so stale checks and "before" values stay
 * accurate. The permission is checked again inside the transaction: the user
 * needs one of `allowed`.
 */
export async function withPatientLock<T>(
  session: Session,
  patientId: string,
  work: (tx: Tx) => Promise<T>,
  allowed: readonly string[] = [EDIT_CLINICAL],
): Promise<T> {
  const { organizationId } = session;
  if (!UUID_PATTERN.test(patientId)) throw new ClinicalInputError("Patient not found.");

  try {
    return await prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "Patient"
        WHERE "organizationId" = ${organizationId}::uuid AND "id" = ${patientId}::uuid AND "deletedAt" IS NULL
        FOR UPDATE`;
      if (locked.length === 0) throw new ClinicalInputError("Patient not found.");

      const permissions = await getEffectivePermissions(session.userId, organizationId, tx);
      if (!allowed.some((key) => permissions.has(key))) throw new ForbiddenError(allowed[0]);
      return work(tx);
    });
  } catch (error) {
    throw toInputError(error);
  }
}

const withProfileLock = <T>(session: Session, patientId: string, work: (tx: Tx) => Promise<T>) =>
  withPatientLock(session, patientId, work, PROFILE_EDITORS);

/** Turns known database rejections into messages staff can act on. */
function toInputError(error: unknown): unknown {
  if (error instanceof ClinicalInputError || error instanceof ForbiddenError) return error;
  const message = error instanceof Error ? error.message : "";
  const code = error instanceof Prisma.PrismaClientKnownRequestError ? error.code : null;
  if (code === "P2002" || message.includes("PatientAllergy_active_substance_key")) {
    return new ClinicalInputError("This substance is already on the patient's active allergy list.", "substanceName");
  }
  if (message.includes("is not plausible")) {
    return new ClinicalInputError("Height and weight give an implausible BMI. Check both values.", "weightLbs");
  }
  if (message.includes("marked NKDA") || message.includes("cannot be marked NKDA")) {
    return new ClinicalInputError("The allergy list changed while you were saving. Reload the page and try again.");
  }
  return error;
}

export async function audit(
  tx: Tx,
  session: Session,
  action: "CREATE" | "UPDATE",
  resourceType: string,
  resourceId: string,
  changes: { before: Json; after: Json },
) {
  await recordAuditLog({ action, resourceType, resourceId, changes }, { db: tx, session });
}

const nkdaSnapshot = (recordedAt: Date | null, userId: string | null) => ({
  nkdaRecordedAt: recordedAt ? recordedAt.toISOString() : null,
  nkdaRecordedByUserId: userId,
});

/** Clears NKDA when an active medication allergy is about to be saved. Returns true if it did. */
async function clearNkdaFor(tx: Tx, session: Session, patientId: string): Promise<boolean> {
  const { organizationId } = session;
  const patient = await tx.patient.findFirstOrThrow({
    where: { id: patientId, organizationId },
    select: { nkdaRecordedAt: true, nkdaRecordedByUserId: true },
  });
  if (!patient.nkdaRecordedAt) return false;

  await tx.patient.update({
    where: { organizationId_id: { organizationId, id: patientId } },
    data: { nkdaRecordedAt: null, nkdaRecordedByUserId: null },
  });
  await audit(tx, session, "UPDATE", "Patient", patientId, {
    before: nkdaSnapshot(patient.nkdaRecordedAt, patient.nkdaRecordedByUserId),
    after: nkdaSnapshot(null, null),
  });
  return true;
}

const NKDA_CLEARED = "NKDA was cleared because the patient now has an active drug allergy.";

// Allergies

export async function addAllergy(session: Session, patientId: string, input: AllergyInput) {
  const { organizationId } = session;
  return withProfileLock(session, patientId, async (tx) => {
    const clearedNkda = input.allergenType === "MEDICATION" && (await clearNkdaFor(tx, session, patientId));
    const row = await tx.patientAllergy.create({
      data: {
        organizationId,
        patientId,
        recordedByUserId: session.userId,
        allergenType: input.allergenType,
        substanceName: input.substanceName,
        reaction: input.reaction,
        severity: input.severity,
        status: "ACTIVE",
        onsetDate: input.onsetDate ? dateFromIso(input.onsetDate) : null,
      },
    });
    await audit(tx, session, "CREATE", "PatientAllergy", row.id, {
      before: null,
      after: { patientId, ...input, status: row.status },
    });
    return { section: await loadAllergySection(tx, organizationId, patientId), notice: clearedNkda ? NKDA_CLEARED : undefined };
  });
}

export async function setAllergyStatus(
  session: Session,
  patientId: string,
  allergyId: string,
  status: AllergyStatus,
  expectedUpdatedAt: string,
) {
  const { organizationId } = session;
  if (!UUID_PATTERN.test(allergyId)) throw new ClinicalInputError("Allergy not found.");
  return withProfileLock(session, patientId, async (tx) => {
    const current = await tx.patientAllergy.findFirst({
      where: { id: allergyId, organizationId, patientId, deletedAt: null },
      select: { status: true, allergenType: true, updatedAt: true },
    });
    if (!current) throw new ClinicalInputError("Allergy not found.");
    if (current.updatedAt.toISOString() !== expectedUpdatedAt) throw new ClinicalInputError(STALE_MESSAGE);
    if (current.status === status) return { section: await loadAllergySection(tx, organizationId, patientId) };

    const clearedNkda =
      status === "ACTIVE" && current.allergenType === "MEDICATION" && (await clearNkdaFor(tx, session, patientId));
    await tx.patientAllergy.update({ where: { organizationId_id: { organizationId, id: allergyId } }, data: { status } });
    await audit(tx, session, "UPDATE", "PatientAllergy", allergyId, {
      before: { status: current.status },
      after: { status },
    });
    return { section: await loadAllergySection(tx, organizationId, patientId), notice: clearedNkda ? NKDA_CLEARED : undefined };
  });
}

/** Marks (on) or clears (off) No Known Drug Allergies. */
export async function setNkda(session: Session, patientId: string, on: boolean) {
  const { organizationId } = session;
  return withProfileLock(session, patientId, async (tx) => {
    const patient = await tx.patient.findFirstOrThrow({
      where: { id: patientId, organizationId },
      select: { nkdaRecordedAt: true, nkdaRecordedByUserId: true },
    });
    if (on === (patient.nkdaRecordedAt !== null)) return { section: await loadAllergySection(tx, organizationId, patientId) };

    if (on) {
      const activeDrugAllergies = await tx.patientAllergy.count({
        where: { organizationId, patientId, allergenType: "MEDICATION", status: "ACTIVE", deletedAt: null },
      });
      if (activeDrugAllergies > 0) {
        throw new ClinicalInputError("The patient has an active drug allergy, so NKDA can't be marked.");
      }
    }
    const recordedAt = on ? new Date() : null;
    const recordedBy = on ? session.userId : null;
    await tx.patient.update({
      where: { organizationId_id: { organizationId, id: patientId } },
      data: { nkdaRecordedAt: recordedAt, nkdaRecordedByUserId: recordedBy },
    });
    await audit(tx, session, "UPDATE", "Patient", patientId, {
      before: nkdaSnapshot(patient.nkdaRecordedAt, patient.nkdaRecordedByUserId),
      after: nkdaSnapshot(recordedAt, recordedBy),
    });
    return { section: await loadAllergySection(tx, organizationId, patientId) };
  });
}

// Problems

export async function addProblem(session: Session, patientId: string, input: ProblemInput) {
  const { organizationId } = session;
  return withProfileLock(session, patientId, async (tx) => {
    const row = await tx.patientProblem.create({
      data: {
        organizationId,
        patientId,
        recordedByUserId: session.userId,
        icd10Code: input.icd10Code,
        description: input.description,
        status: input.status,
        onsetDate: input.onsetDate ? dateFromIso(input.onsetDate) : null,
        resolvedDate: input.resolvedDate ? dateFromIso(input.resolvedDate) : null,
        notes: input.notes,
      },
    });
    await audit(tx, session, "CREATE", "PatientProblem", row.id, { before: null, after: { patientId, ...input } });
    return loadProblems(tx, organizationId, patientId);
  });
}

export async function setProblemStatus(
  session: Session,
  patientId: string,
  problemId: string,
  status: ProblemStatus,
  resolvedDate: string | null,
  expectedUpdatedAt: string,
) {
  const { organizationId } = session;
  if (!UUID_PATTERN.test(problemId)) throw new ClinicalInputError("Problem not found.");
  return withProfileLock(session, patientId, async (tx) => {
    const current = await tx.patientProblem.findFirst({
      where: { id: problemId, organizationId, patientId, deletedAt: null },
      select: { status: true, onsetDate: true, resolvedDate: true, updatedAt: true },
    });
    if (!current) throw new ClinicalInputError("Problem not found.");
    if (current.updatedAt.toISOString() !== expectedUpdatedAt) throw new ClinicalInputError(STALE_MESSAGE);

    const newResolved = status === "RESOLVED" ? resolvedDate : null;
    if (status === "RESOLVED" && !newResolved) throw new ClinicalInputError("Enter the date the problem resolved.");
    const onset = isoOrNull(current.onsetDate);
    if (newResolved && onset && newResolved < onset) {
      throw new ClinicalInputError("Resolved date can't be before the onset date.");
    }

    const { keys, changes } = diff(
      { status: current.status, resolvedDate: isoOrNull(current.resolvedDate) },
      { status, resolvedDate: newResolved },
    );
    if (keys.length > 0) {
      await tx.patientProblem.update({
        where: { organizationId_id: { organizationId, id: problemId } },
        data: { status, resolvedDate: newResolved ? dateFromIso(newResolved) : null },
      });
      await audit(tx, session, "UPDATE", "PatientProblem", problemId, changes);
    }
    return loadProblems(tx, organizationId, patientId);
  });
}

// Medications

export async function addMedication(session: Session, patientId: string, input: MedicationInput) {
  const { organizationId } = session;
  return withProfileLock(session, patientId, async (tx) => {
    const row = await tx.patientMedication.create({
      data: {
        organizationId,
        patientId,
        recordedByUserId: session.userId,
        medicationName: input.medicationName,
        dosage: input.dosage,
        route: input.route,
        frequency: input.frequency,
        sig: input.sig,
        status: input.status,
        startDate: input.startDate ? dateFromIso(input.startDate) : null,
        prescribedByName: input.prescribedByName,
      },
    });
    await audit(tx, session, "CREATE", "PatientMedication", row.id, { before: null, after: { patientId, ...input } });
    return loadMedications(tx, organizationId, patientId);
  });
}

export async function setMedicationStatus(
  session: Session,
  patientId: string,
  medicationId: string,
  status: Extract<MedicationStatus, "ACTIVE" | "ON_HOLD" | "DISCONTINUED">,
  today: string,
  expectedUpdatedAt: string,
) {
  const { organizationId } = session;
  if (!UUID_PATTERN.test(medicationId)) throw new ClinicalInputError("Medication not found.");
  return withProfileLock(session, patientId, async (tx) => {
    const current = await tx.patientMedication.findFirst({
      where: { id: medicationId, organizationId, patientId, deletedAt: null },
      select: { status: true, startDate: true, endDate: true, updatedAt: true },
    });
    if (!current) throw new ClinicalInputError("Medication not found.");
    if (current.updatedAt.toISOString() !== expectedUpdatedAt) throw new ClinicalInputError(STALE_MESSAGE);
    if (current.status === "DISCONTINUED" || current.status === "COMPLETED") {
      throw new ClinicalInputError("This medication is no longer active. Add it again to restart it.");
    }

    // Discontinuing sets the end date to today (or the start date, if that is later).
    const start = isoOrNull(current.startDate);
    const endDate =
      status === "DISCONTINUED" ? (isoOrNull(current.endDate) ?? (start && start > today ? start : today)) : isoOrNull(current.endDate);

    const { keys, changes } = diff({ status: current.status, endDate: isoOrNull(current.endDate) }, { status, endDate });
    if (keys.length > 0) {
      await tx.patientMedication.update({
        where: { organizationId_id: { organizationId, id: medicationId } },
        data: { status, endDate: endDate ? dateFromIso(endDate) : null },
      });
      await audit(tx, session, "UPDATE", "PatientMedication", medicationId, changes);
    }
    return loadMedications(tx, organizationId, patientId);
  });
}

// Vitals

export async function recordVital(session: Session, patientId: string, input: VitalInput) {
  const { organizationId } = session;
  return withProfileLock(session, patientId, async (tx) => {
    const row = await tx.patientVital.create({
      data: { organizationId, patientId, recordedByUserId: session.userId, ...input },
      select: { id: true, bmi: true },
    });
    await audit(tx, session, "CREATE", "PatientVital", row.id, {
      before: null,
      after: { patientId, ...input, recordedAt: input.recordedAt.toISOString(), bmi: numberOrNull(row.bmi) },
    });
    return loadVitals(tx, organizationId, patientId);
  });
}
