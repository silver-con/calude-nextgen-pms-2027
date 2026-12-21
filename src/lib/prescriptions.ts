// Prescriptions. Every query is limited to the session's organization and to
// one patient. Every change is saved in one transaction with its AuditLog rows,
// using the Clinical Profile's patient lock. A signed prescription is frozen by
// the database; only its status moves on. The page VIEW is recorded by
// getPatientChart.
import "server-only";
import type { Prisma } from "@/app/generated/prisma/client";
import { findAllergyMatches } from "./allergy-match";
import { ForbiddenError, getEffectivePermissions, type Session } from "./auth";
import { audit, ClinicalInputError, diff, withPatientLock } from "./clinical";
import { dateFromIso } from "./clinical-input";
import { checkHeader, EDIT_NOTES, getNoteAccess, SIGN_NOTES } from "./encounters";
import { checkVisit, loadOrderFormOptions } from "./labs";
import { toIsoDate, todayIn } from "./patient-format";
import { type DbClient, prisma } from "./prisma";
import { canAccept, EPCS_NOTICE, isControlled, isLive, type RxFormOptions, type RxItem, type RxSafety, type RxSaved } from "./rx-format";
import type { RxInput } from "./rx-input";

const RX = "Prescription";
const MEDICATION = "PatientMedication";
const NOT_FOUND = "Prescription not found.";
const WRONG_STATUS = "This step isn't available for the prescription's current status.";
const STALE_MESSAGE =
  "Someone else changed this prescription after you opened it. Copy anything you need, then reload the page to see the latest version.";

type Tx = Prisma.TransactionClient;

const personName = (user: { firstName: string; lastName: string }) => `${user.firstName} ${user.lastName}`;
const isoOrNull = (date: Date | null) => date?.toISOString() ?? null;
const rowKey = (organizationId: string, id: string) => ({ organizationId_id: { organizationId, id } });

/**
 * Same rules as SOAP notes and labs: viewing needs patient.view and soap.view,
 * changes also need soap.edit, and signing also needs rx.prescribe.
 */
export const getRxAccess = getNoteAccess;

// ─── Loading ────────────────────────────────────────────────

const person = { select: { id: true, firstName: true, lastName: true } } as const;

const rxSelect = {
  id: true,
  rxNumber: true,
  status: true,
  medicationName: true,
  genericName: true,
  rxNormCode: true,
  ndcCode: true,
  strength: true,
  dosageForm: true,
  route: true,
  deaSchedule: true,
  sig: true,
  quantity: true,
  quantityUnit: true,
  daysSupply: true,
  refills: true,
  dispenseAsWritten: true,
  pharmacyNotes: true,
  pharmacyName: true,
  pharmacyNcpdpId: true,
  pharmacyPhone: true,
  pharmacyAddress: true,
  allergyOverrideReason: true,
  cancellationReason: true,
  discontinuationReason: true,
  createdAt: true,
  updatedAt: true,
  signedAt: true,
  pharmacyAcceptedAt: true,
  cancelledAt: true,
  discontinuedAt: true,
  prescriber: person,
  createdBy: person,
  location: { select: { id: true, name: true } },
  encounter: { select: { id: true, encounterDate: true, status: true } },
  patientMedication: { select: { id: true, medicationName: true } },
} satisfies Prisma.PrescriptionSelect;

type RxRow = Prisma.PrescriptionGetPayload<{ select: typeof rxSelect }>;

function toItem({ patientMedication, ...rx }: RxRow): RxItem {
  return {
    ...rx,
    quantity: rx.quantity.toNumber(),
    createdAt: rx.createdAt.toISOString(),
    updatedAt: rx.updatedAt.toISOString(),
    signedAt: isoOrNull(rx.signedAt),
    pharmacyAcceptedAt: isoOrNull(rx.pharmacyAcceptedAt),
    cancelledAt: isoOrNull(rx.cancelledAt),
    discontinuedAt: isoOrNull(rx.discontinuedAt),
    prescriber: { id: rx.prescriber.id, name: personName(rx.prescriber) },
    createdBy: personName(rx.createdBy),
    encounter: rx.encounter && { ...rx.encounter, encounterDate: rx.encounter.encounterDate.toISOString() },
    medication: patientMedication,
  };
}

/** The patient's prescriptions, newest first. Drafts are only for people who can write them. */
export async function listPrescriptions(
  organizationId: string,
  patientId: string,
  includeDrafts: boolean,
): Promise<RxItem[]> {
  const rows = await prisma.prescription.findMany({
    where: { organizationId, patientId, deletedAt: null, ...(includeDrafts ? {} : { status: { not: "DRAFT" } }) },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: rxSelect,
  });
  return rows.map(toItem);
}

/** Active allergies, and Active and On hold medications. */
export async function loadRxSafety(organizationId: string, patientId: string, db: DbClient = prisma): Promise<RxSafety> {
  const live = { organizationId, patientId, deletedAt: null };
  const allergies = await db.patientAllergy.findMany({
    where: { ...live, status: "ACTIVE" },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true, substanceName: true, rxNormCode: true, reaction: true, severity: true },
  });
  const patient = await db.patient.findFirst({
    where: { id: patientId, organizationId, deletedAt: null },
    select: { nkdaRecordedAt: true },
  });
  const medications = await db.patientMedication.findMany({
    where: { ...live, status: { in: ["ACTIVE", "ON_HOLD"] } },
    orderBy: [{ medicationName: "asc" }, { id: "asc" }],
    select: { id: true, medicationName: true, rxNormCode: true, dosage: true, sig: true, status: true },
  });
  return {
    allergies,
    nkda: Boolean(patient?.nkdaRecordedAt),
    medications: medications.map((medication) => ({
      ...medication,
      status: medication.status === "ON_HOLD" ? ("ON_HOLD" as const) : ("ACTIVE" as const),
    })),
  };
}

type PreferredPharmacy = {
  primaryProviderId: string | null;
  preferredPharmacyName: string | null;
  preferredPharmacyNcpdpId: string | null;
  preferredPharmacyPhone: string | null;
  preferredPharmacyAddress: string | null;
};

export async function loadRxFormOptions(
  session: Session,
  patientId: string,
  patient: PreferredPharmacy,
): Promise<RxFormOptions> {
  const { providers, locations, visits, defaultProviderId, defaultLocationId } = await loadOrderFormOptions(
    session,
    patientId,
    patient.primaryProviderId,
  );
  return {
    providers,
    locations,
    visits: visits.map(({ id, encounterDate, chiefComplaint }) => ({ id, encounterDate, chiefComplaint })),
    defaultProviderId,
    defaultLocationId,
    pharmacy: {
      pharmacyName: patient.preferredPharmacyName ?? "",
      pharmacyNcpdpId: patient.preferredPharmacyNcpdpId ?? "",
      pharmacyPhone: patient.preferredPharmacyPhone ?? "",
      pharmacyAddress: patient.preferredPharmacyAddress ?? "",
    },
  };
}

// ─── Saving ─────────────────────────────────────────────────

/** Reads permissions inside the transaction, so a revoked permission stops the save. */
async function requireRxAccess(tx: Tx, session: Session, need: "edit" | "sign") {
  const access = getRxAccess(await getEffectivePermissions(session.userId, session.organizationId, tx));
  if (!access.canEdit) throw new ForbiddenError(EDIT_NOTES);
  if (need === "sign" && !access.canSign) throw new ForbiddenError(SIGN_NOTES);
}

async function loadRow(tx: Tx, organizationId: string, patientId: string, rxId: string): Promise<RxRow> {
  const row = await tx.prescription.findFirst({
    where: { id: rxId, organizationId, patientId, deletedAt: null },
    select: rxSelect,
  });
  if (!row) throw new ClinicalInputError(NOT_FOUND);
  return row;
}

async function saved(tx: Tx, organizationId: string, patientId: string, rxId: string): Promise<RxSaved> {
  return {
    prescription: toItem(await loadRow(tx, organizationId, patientId, rxId)),
    safety: await loadRxSafety(organizationId, patientId, tx),
  };
}

/**
 * Locks the patient, checks the permission and that the prescription is the
 * version the user was looking at, runs `work`, and returns the fresh data.
 */
async function changeRx(
  session: Session,
  patientId: string,
  rxId: string,
  expectedUpdatedAt: string,
  need: "edit" | "sign",
  work: (tx: Tx, current: RxRow) => Promise<void>,
): Promise<RxSaved> {
  const { organizationId } = session;
  return withPatientLock(session, patientId, async (tx) => {
    await requireRxAccess(tx, session, need);
    const current = await loadRow(tx, organizationId, patientId, rxId);
    if (current.updatedAt.toISOString() !== expectedUpdatedAt) throw new ClinicalInputError(STALE_MESSAGE);
    await work(tx, current);
    return saved(tx, organizationId, patientId, rxId);
  });
}

type StatusFields = Pick<
  Prisma.PrescriptionUncheckedUpdateInput,
  | "status"
  | "signedAt"
  | "signedByUserId"
  | "patientMedicationId"
  | "pharmacyAcceptedAt"
  | "cancelledAt"
  | "cancellationReason"
  | "discontinuedAt"
  | "discontinuationReason"
>;

/** Changes the status columns and records an UPDATE with their before and after values. */
async function updateStatus(
  tx: Tx,
  session: Session,
  current: RxRow,
  data: { [K in keyof StatusFields]: Extract<StatusFields[K], string | Date> },
) {
  await tx.prescription.update({ where: rowKey(session.organizationId, current.id), data });
  // The signer and medication are set once, when the draft is signed.
  const old: Record<string, unknown> = { ...current, signedByUserId: null, patientMedicationId: current.patientMedication?.id };
  const plain = (value: unknown) => (value instanceof Date ? value.toISOString() : typeof value === "string" ? value : null);
  const entries = Object.entries(data);
  const { changes } = diff(
    Object.fromEntries(entries.map(([key]) => [key, plain(old[key])])),
    Object.fromEntries(entries.map(([key, value]) => [key, plain(value)])),
  );
  await audit(tx, session, "UPDATE", RX, current.id, changes);
}

async function checkRxHeader(tx: Tx, organizationId: string, patientId: string, input: RxInput, current?: RxRow) {
  const { locationId, prescriberId, encounterId } = input;
  await checkHeader(
    tx,
    organizationId,
    { locationId, providerId: prescriberId },
    current && { locationId: current.location.id, providerId: current.prescriber.id },
  );
  if (encounterId !== (current?.encounter?.id ?? null)) await checkVisit(tx, organizationId, patientId, encounterId);
}

/** Creates a draft with the next RX- number. */
export async function createPrescription(session: Session, patientId: string, input: RxInput): Promise<RxSaved> {
  const { organizationId, userId } = session;
  return withPatientLock(session, patientId, async (tx) => {
    await requireRxAccess(tx, session, "edit");
    await checkRxHeader(tx, organizationId, patientId, input);
    const [{ lastValue }] = await tx.$queryRaw<{ lastValue: number }[]>`
      INSERT INTO "OrganizationSequence" ("organizationId", "key", "lastValue", "updatedAt")
      VALUES (${organizationId}::uuid, 'RX', 1001, now())
      ON CONFLICT ("organizationId", "key")
      DO UPDATE SET "lastValue" = "OrganizationSequence"."lastValue" + 1, "updatedAt" = now()
      RETURNING "lastValue"`;
    const rxNumber = `RX-${String(lastValue).padStart(6, "0")}`;
    const { id } = await tx.prescription.create({
      data: { ...input, organizationId, patientId, rxNumber, createdByUserId: userId },
      select: { id: true },
    });
    await audit(tx, session, "CREATE", RX, id, {
      before: null,
      after: { rxNumber, patientId, ...input, status: "DRAFT" },
    });
    return saved(tx, organizationId, patientId, id);
  });
}

export async function savePrescriptionDraft(
  session: Session,
  patientId: string,
  rxId: string,
  input: RxInput,
  expectedUpdatedAt: string,
): Promise<RxSaved> {
  const { organizationId } = session;
  return changeRx(session, patientId, rxId, expectedUpdatedAt, "edit", async (tx, current) => {
    if (current.status !== "DRAFT") throw new ClinicalInputError("This prescription was already signed. Reload the page.");
    await checkRxHeader(tx, organizationId, patientId, input, current);
    const before: RxInput = {
      medicationName: current.medicationName,
      genericName: current.genericName,
      rxNormCode: current.rxNormCode,
      ndcCode: current.ndcCode,
      strength: current.strength,
      dosageForm: current.dosageForm,
      route: current.route,
      deaSchedule: current.deaSchedule,
      sig: current.sig,
      quantity: current.quantity.toNumber(),
      quantityUnit: current.quantityUnit,
      daysSupply: current.daysSupply,
      refills: current.refills,
      dispenseAsWritten: current.dispenseAsWritten,
      pharmacyNotes: current.pharmacyNotes,
      pharmacyName: current.pharmacyName,
      pharmacyNcpdpId: current.pharmacyNcpdpId,
      pharmacyPhone: current.pharmacyPhone,
      pharmacyAddress: current.pharmacyAddress,
      allergyOverrideReason: current.allergyOverrideReason,
      prescriberId: current.prescriber.id,
      locationId: current.location.id,
      encounterId: current.encounter?.id ?? null,
    };
    const { keys, changes } = diff(before, input);
    if (keys.length === 0) return;
    await tx.prescription.update({ where: rowKey(organizationId, rxId), data: input });
    await audit(tx, session, "UPDATE", RX, rxId, changes);
  });
}

const medicationSelect = {
  id: true,
  medicationName: true,
  rxNormCode: true,
  dosage: true,
  route: true,
  frequency: true,
  sig: true,
  status: true,
  startDate: true,
  endDate: true,
  prescribedByName: true,
} satisfies Prisma.PatientMedicationSelect;

/** Adds the drug to the Clinical Profile, or updates `medicationId` to match. Returns its id. */
async function syncMedication(
  tx: Tx,
  session: Session,
  patientId: string,
  rx: RxRow,
  medicationId: string | null,
  today: string,
): Promise<string> {
  const { organizationId, userId } = session;
  const fields = {
    medicationName: rx.medicationName,
    rxNormCode: rx.rxNormCode,
    dosage: rx.strength,
    route: rx.route,
    sig: rx.sig,
    status: "ACTIVE" as const,
    prescribedByName: personName(rx.prescriber),
  };
  if (!medicationId) {
    const { id } = await tx.patientMedication.create({
      data: { ...fields, organizationId, patientId, recordedByUserId: userId, startDate: dateFromIso(today) },
      select: { id: true },
    });
    await audit(tx, session, "CREATE", MEDICATION, id, {
      before: null,
      after: { patientId, ...fields, startDate: today, rxNumber: rx.rxNumber },
    });
    return id;
  }

  const current = await tx.patientMedication.findFirst({
    where: { id: medicationId, organizationId, patientId, deletedAt: null, status: { in: ["ACTIVE", "ON_HOLD"] } },
    select: medicationSelect,
  });
  if (!current) throw new ClinicalInputError("The chosen medication is no longer current. Close this window and choose again.");
  // The old frequency may contradict new directions, so it goes with them.
  const next = {
    ...fields,
    frequency: current.sig === rx.sig ? current.frequency : null,
    endDate: null,
  };
  const { keys, changes } = diff(
    { ...current, startDate: null, endDate: current.endDate && toIsoDate(current.endDate) },
    next,
  );
  if (keys.length > 0) {
    await tx.patientMedication.update({ where: rowKey(organizationId, medicationId), data: next });
    await audit(tx, session, "UPDATE", MEDICATION, medicationId, {
      before: changes.before,
      after: { ...changes.after, rxNumber: rx.rxNumber },
    });
  }
  return medicationId;
}

/** Signs a draft and updates the Clinical Profile in the same transaction. */
export async function signPrescription(
  session: Session,
  patientId: string,
  rxId: string,
  expectedUpdatedAt: string,
  /** The medication to update, or null to add a new one. */
  medicationId: string | null,
  timeZone: string,
): Promise<RxSaved> {
  const { organizationId, userId } = session;
  return changeRx(session, patientId, rxId, expectedUpdatedAt, "sign", async (tx, current) => {
    if (current.status !== "DRAFT") throw new ClinicalInputError("This prescription was already signed.");
    if (isControlled(current.deaSchedule)) throw new ClinicalInputError(EPCS_NOTICE);
    if (current.prescriber.id !== userId) {
      throw new ClinicalInputError(`Only the prescriber, ${personName(current.prescriber)}, can sign this prescription.`);
    }
    if (!current.pharmacyName) throw new ClinicalInputError("Add a pharmacy before signing.", "pharmacyName");
    // The patient is locked, so this is the list the signature relies on.
    const { allergies } = await loadRxSafety(organizationId, patientId, tx);
    if (findAllergyMatches(current, allergies).length > 0 && !current.allergyOverrideReason) {
      throw new ClinicalInputError(
        "This drug matches an active allergy. Enter an override reason before signing.",
        "allergyOverrideReason",
      );
    }
    const patientMedicationId = await syncMedication(tx, session, patientId, current, medicationId, todayIn(timeZone));
    await updateStatus(tx, session, current, {
      status: "SIGNED_SENT",
      signedAt: new Date(),
      signedByUserId: userId,
      patientMedicationId,
    });
  });
}

export async function markAccepted(session: Session, patientId: string, rxId: string, expectedUpdatedAt: string) {
  return changeRx(session, patientId, rxId, expectedUpdatedAt, "edit", async (tx, current) => {
    if (!canAccept(current.status)) throw new ClinicalInputError(WRONG_STATUS);
    await updateStatus(tx, session, current, { status: "PHARMACY_ACCEPTED", pharmacyAcceptedAt: new Date() });
  });
}

/** Stops the linked medication, unless another signed prescription still uses it. */
async function stopMedication(tx: Tx, session: Session, patientId: string, rx: RxRow, today: string) {
  const { organizationId } = session;
  if (!rx.patientMedication) return;
  const medicationId = rx.patientMedication.id;
  const others = await tx.prescription.count({
    where: {
      organizationId,
      patientId,
      patientMedicationId: medicationId,
      id: { not: rx.id },
      status: { in: ["SIGNED_SENT", "PHARMACY_ACCEPTED"] },
    },
  });
  if (others > 0) return;
  const medication = await tx.patientMedication.findFirst({
    where: { id: medicationId, organizationId, patientId, deletedAt: null, status: { in: ["ACTIVE", "ON_HOLD"] } },
    select: medicationSelect,
  });
  if (!medication) return;
  const start = medication.startDate && toIsoDate(medication.startDate);
  const endDate = start && start > today ? start : today;
  await tx.patientMedication.update({
    where: rowKey(organizationId, medication.id),
    data: { status: "DISCONTINUED", endDate: dateFromIso(endDate) },
  });
  await audit(tx, session, "UPDATE", MEDICATION, medication.id, {
    before: { status: medication.status, endDate: medication.endDate && toIsoDate(medication.endDate) },
    after: { status: "DISCONTINUED", endDate, rxNumber: rx.rxNumber },
  });
}

/** Cancels or discontinues a signed prescription. Discontinuing always stops the medication. */
export async function endPrescription(
  session: Session,
  patientId: string,
  rxId: string,
  expectedUpdatedAt: string,
  end: { status: "CANCELLED" | "DISCONTINUED"; reason: string; stopMedication: boolean },
  timeZone: string,
) {
  return changeRx(session, patientId, rxId, expectedUpdatedAt, "edit", async (tx, current) => {
    if (!isLive(current.status)) throw new ClinicalInputError(WRONG_STATUS);
    const now = new Date();
    await updateStatus(
      tx,
      session,
      current,
      end.status === "CANCELLED"
        ? { status: "CANCELLED", cancelledAt: now, cancellationReason: end.reason }
        : { status: "DISCONTINUED", discontinuedAt: now, discontinuationReason: end.reason },
    );
    if (end.status === "DISCONTINUED" || end.stopMedication) {
      await stopMedication(tx, session, patientId, current, todayIn(timeZone));
    }
  });
}
