// The printable After-Visit Summary. Every query is limited to the session's
// organization and to one patient. Drafts can never be printed.
import "server-only";
import { letterheadLocation, letterheadOrganization, toLetterhead } from "@/src/components/print/letterhead";
import { recordAuditLog } from "./audit";
import type { Session } from "./auth";
import { loadClinicalProfile } from "./clinical";
import { bySeverity, type VitalItem } from "./clinical-format";
import { localDateTimeIn } from "./clinical-input";
import { loadNoteTasks } from "./encounter-tasks";
import { loadEncounter } from "./encounters";
import { formatAge, formatDate, fullName } from "./patient-format";
import { prisma } from "./prisma";

const VITALS: { label: string; read: (vital: VitalItem) => string | null }[] = [
  {
    label: "Blood pressure",
    read: (v) => (v.bpSystolic === null || v.bpDiastolic === null ? null : `${v.bpSystolic}/${v.bpDiastolic} mmHg`),
  },
  { label: "Pulse", read: (v) => (v.heartRate === null ? null : `${v.heartRate} bpm`) },
  { label: "Temperature", read: (v) => (v.tempFahrenheit === null ? null : `${v.tempFahrenheit.toFixed(1)} °F`) },
  { label: "Breathing rate", read: (v) => (v.respiratoryRate === null ? null : `${v.respiratoryRate} per min`) },
  { label: "Oxygen (SpO2)", read: (v) => (v.spo2Percent === null ? null : `${v.spo2Percent}%`) },
  { label: "Height", read: (v) => (v.heightInches === null ? null : `${v.heightInches} in`) },
  { label: "Weight", read: (v) => (v.weightLbs === null ? null : `${v.weightLbs} lb`) },
  { label: "BMI", read: (v) => v.bmi?.toFixed(1) ?? null },
  { label: "Pain", read: (v) => (v.painScore === null ? null : `${v.painScore} of 10`) },
];

/**
 * Everything on the handout. Records the HIPAA EXPORT entry before returning
 * it, so nothing is shown if the audit fails. Null when the visit is a draft or
 * does not belong to this patient and organization; that records nothing.
 */
export async function openVisitSummary(session: Session, patientId: string, encounterId: string) {
  const { organizationId } = session;
  const encounter = await loadEncounter(organizationId, patientId, encounterId, false);
  if (!encounter) return null;

  const [row, profile, { tasks }] = await Promise.all([
    prisma.encounter.findFirst({
      where: {
        organizationId,
        id: encounter.id,
        patientId,
        deletedAt: null,
        status: { in: ["SIGNED", "AMENDED"] },
        patient: { deletedAt: null },
      },
      select: {
        organization: { select: letterheadOrganization },
        location: { select: letterheadLocation },
        patient: { select: { firstName: true, middleName: true, lastName: true, dateOfBirth: true, mrn: true } },
        prescriptions: {
          // Stopped or cancelled ones are left out, so nobody takes them by mistake.
          where: { organizationId, patientId, deletedAt: null, status: { in: ["SIGNED_SENT", "PHARMACY_ACCEPTED"] } },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
          select: {
            id: true,
            medicationName: true,
            strength: true,
            sig: true,
            quantity: true,
            quantityUnit: true,
            refills: true,
            pharmacyName: true,
            pharmacyPhone: true,
          },
        },
      },
    }),
    loadClinicalProfile(organizationId, patientId),
    loadNoteTasks(organizationId, encounter.id),
  ]);
  if (!row) return null;

  const { patient, organization, location } = row;
  const timeZone = location.timezone ?? organization.timezone;
  const dayOf = (iso: string) => localDateTimeIn(timeZone, new Date(iso)).slice(0, 10);
  const visitDay = dayOf(encounter.encounterDate);
  const dayVitals = profile.vitals.filter(({ recordedAt }) => dayOf(recordedAt) === visitDay);

  await recordAuditLog(
    { action: "EXPORT", resourceType: "AfterVisitSummary", resourceId: encounter.id },
    { session },
  );
  return {
    encounter,
    timeZone,
    visitDay,
    letterhead: toLetterhead(organization, location),
    patient: {
      name: fullName(patient),
      dob: formatDate(patient.dateOfBirth),
      age: formatAge(patient.dateOfBirth, visitDay),
      mrn: patient.mrn,
    },
    allergies: profile.allergies.filter(({ status }) => status === "ACTIVE").sort(bySeverity),
    isNkda: profile.nkda !== null,
    /** The newest value of each measurement taken that day. */
    vitals: VITALS.flatMap(({ label, read }): [string, string][] => {
      const value = dayVitals.map(read).find((text) => text !== null);
      return value ? [[label, value]] : [];
    }),
    // Completion notes stay out: nurses write them for staff.
    procedures: tasks
      .flatMap(({ id, title, status, completedAt }) =>
        status === "COMPLETED" && completedAt ? [{ id, title, completedAt }] : [],
      )
      .sort((a, b) => a.completedAt.localeCompare(b.completedAt)),
    prescriptions: row.prescriptions.map(({ quantity, ...rx }) => ({ ...rx, quantity: quantity.toNumber() })),
  };
}
