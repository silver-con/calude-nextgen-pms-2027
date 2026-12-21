// The clinic home page. Read-only: every query is limited to the session's
// organization, and a section's queries run only when the user may see it.
// Nothing here is audited; opening a chart, schedule day or claim is.
import "server-only";
import type { Prisma } from "@/app/generated/prisma/client";
import { addDays, intakeStart } from "./appointment-format";
import { listScheduleLocations, VIEW_SCHEDULE } from "./appointments";
import type { Session } from "./auth";
import { listReadyVisits, loadBillingTotals, VIEW_BILLING } from "./billing";
import { vitalsSummary } from "./clinical-format";
import { zonedTimeToUtc } from "./clinical-input";
import { type LocationAccess, getLocationAccess } from "./location-access";
import { getNoteAccess } from "./encounters";
import { todayIn } from "./patient-format";
import { getOrganizationTimezone, VIEW_PATIENTS } from "./patients";
import { prisma } from "./prisma";

/** Rows shown per list. The schedule shows the whole day. */
const LIST_LIMIT = 8;
export const EXPIRING_DAYS = 14;

const personName = (person: { firstName: string; lastName: string }) => `${person.firstName} ${person.lastName}`;
const patientName = { select: { id: true, firstName: true, lastName: true } };
const location = { select: { timezone: true } };

/** Today's visits at every location, except cancelled ones and no-shows. */
async function loadToday(organizationId: string) {
  const locations = await listScheduleLocations(organizationId);
  const byId = new Map(locations.map((item) => [item.id, item]));
  // A day starts and ends at the location's own midnight.
  const windows = [...new Set(locations.map(({ timeZone }) => timeZone))].map((timeZone): Prisma.AppointmentWhereInput => {
    const today = todayIn(timeZone);
    return {
      locationId: { in: locations.filter((item) => item.timeZone === timeZone).map(({ id }) => id) },
      startTime: {
        gte: zonedTimeToUtc(`${today}T00:00`, timeZone) as Date,
        lt: zonedTimeToUtc(`${addDays(today, 1)}T00:00`, timeZone) as Date,
      },
    };
  });
  const rows = await prisma.appointment.findMany({
    where: { organizationId, deletedAt: null, status: { notIn: ["CANCELLED", "NO_SHOW"] }, OR: windows },
    orderBy: [{ startTime: "asc" }, { id: "asc" }],
    select: {
      id: true,
      startTime: true,
      visitType: true,
      roomNumber: true,
      status: true,
      checkedInAt: true,
      statusChangedAt: true,
      locationId: true,
      patient: patientName,
      provider: patientName,
    },
  });
  return {
    arrived: rows.filter(({ status }) => ["CHECKED_IN", "IN_ROOM", "READY_FOR_PROVIDER"].includes(status)).length,
    appointments: rows.map(({ patient, provider, locationId, startTime, checkedInAt, statusChangedAt, ...row }) => ({
      ...row,
      startTime: startTime.toISOString(),
      checkedInAt: checkedInAt?.toISOString() ?? null,
      statusChangedAt: statusChangedAt?.toISOString() ?? null,
      timeZone: byId.get(locationId)!.timeZone,
      isTelehealth: row.visitType === "TELEHEALTH" || byId.get(locationId)!.isTelehealth,
      /** Named only when the clinic has more than one location. */
      location: locations.length > 1 ? byId.get(locationId)!.name : null,
      patient: { id: patient.id, name: personName(patient) },
      provider: personName(provider),
    })),
  };
}

/** Patients waiting for a provider on any day, at the user's own locations: their own first, then by visit time. */
async function loadReadyPatients(organizationId: string, userId: string, access: LocationAccess) {
  const [locations, rows] = await Promise.all([
    listScheduleLocations(organizationId),
    prisma.appointment.findMany({
      where: {
        organizationId,
        deletedAt: null,
        status: { in: ["READY_FOR_PROVIDER", "PROCEDURE_DONE"] },
        ...(access.all ? {} : { locationId: { in: access.ids } }),
      },
      orderBy: [{ startTime: "asc" }, { id: "asc" }],
      select: {
        id: true,
        startTime: true,
        visitType: true,
        roomNumber: true,
        status: true,
        checkedInAt: true,
        statusChangedAt: true,
        locationId: true,
        patient: patientName,
        provider: patientName,
        encounter: { select: { id: true, deletedAt: true } },
      },
    }),
  ]);
  const byId = new Map(locations.map((item) => [item.id, item]));
  // Newest first, so the first match is the latest set taken at this visit.
  const arrivals = rows.flatMap(({ checkedInAt }) => (checkedInAt ? [checkedInAt.getTime()] : []));
  const vitals =
    arrivals.length > 0
      ? await prisma.patientVital.findMany({
          where: {
            organizationId,
            deletedAt: null,
            patientId: { in: rows.map(({ patient }) => patient.id) },
            recordedAt: { gte: intakeStart(new Date(Math.min(...arrivals))) },
          },
          orderBy: [{ recordedAt: "desc" }, { id: "desc" }],
        })
      : [];
  const summary = (patientId: string, checkedInAt: Date | null) => {
    const latest =
      checkedInAt && vitals.find((vital) => vital.patientId === patientId && vital.recordedAt >= intakeStart(checkedInAt));
    if (!latest) return null;
    const { tempFahrenheit, weightLbs } = latest;
    return vitalsSummary({
      ...latest,
      tempFahrenheit: tempFahrenheit && tempFahrenheit.toNumber(),
      weightLbs: weightLbs && weightLbs.toNumber(),
    });
  };
  return rows
    .map(({ patient, provider, encounter, locationId, startTime, checkedInAt, statusChangedAt, ...row }) => ({
      ...row,
      startTime: startTime.toISOString(),
      checkedInAt: checkedInAt?.toISOString() ?? null,
      statusChangedAt: statusChangedAt?.toISOString() ?? null,
      timeZone: byId.get(locationId)!.timeZone,
      isTelehealth: row.visitType === "TELEHEALTH" || byId.get(locationId)!.isTelehealth,
      patient: personName(patient),
      provider: personName(provider),
      isMine: provider.id === userId,
      /** Null when none were taken at this visit. */
      vitals: summary(patient.id, checkedInAt),
      // The note when there is one. It is started from the Schedule otherwise.
      href:
        encounter && !encounter.deletedAt
          ? `/patients/${patient.id}/encounters/${encounter.id}`
          : `/patients/${patient.id}`,
    }))
    .sort((a, b) => Number(b.isMine) - Number(a.isMine));
}

/** A result that no live correction has replaced. */
const currentResult = { deletedAt: null, replacedBy: { none: { deletedAt: null } } } satisfies Prisma.LabResultItemWhereInput;
const CRITICAL: Prisma.LabOrderWhereInput = {
  results: { some: { ...currentResult, abnormalFlag: { in: ["CRITICAL_LOW", "CRITICAL_HIGH"] } } },
};
const ABNORMAL: Prisma.LabOrderWhereInput = { results: { some: { ...currentResult, abnormalFlag: { not: "NORMAL" } } } };

/** Final lab orders waiting for sign-off: critical first, then abnormal, then the longest waiting. */
async function loadLabs(organizationId: string) {
  const waiting = { organizationId, deletedAt: null, status: "FINAL_RESULTS", patient: { deletedAt: null } } as const;
  const find = (severity: "critical" | "abnormal" | "normal", where: Prisma.LabOrderWhereInput) =>
    prisma.labOrder
      .findMany({
        where: { ...waiting, ...where },
        orderBy: [{ orderedAt: "asc" }, { id: "asc" }],
        take: LIST_LIMIT,
        select: {
          id: true,
          orderNumber: true,
          patient: patientName,
          tests: { where: { deletedAt: null }, orderBy: { createdAt: "asc" }, select: { testName: true } },
        },
      })
      .then((rows) =>
        rows.map(({ patient, tests, ...row }) => ({
          ...row,
          severity,
          patient: { id: patient.id, name: personName(patient) },
          tests: tests.map(({ testName }) => testName).join(", "),
        })),
      );
  const [total, abnormal, critical, ...lists] = await Promise.all([
    prisma.labOrder.count({ where: waiting }),
    prisma.labOrder.count({ where: { ...waiting, ...ABNORMAL } }),
    prisma.labOrder.count({ where: { ...waiting, ...CRITICAL } }),
    find("critical", CRITICAL),
    find("abnormal", { AND: [ABNORMAL, { NOT: CRITICAL }] }),
    find("normal", { NOT: ABNORMAL }),
  ]);
  return { total, abnormal, critical, orders: lists.flat().slice(0, LIST_LIMIT) };
}

/** Unsigned notes, oldest visit first. */
async function loadDraftNotes(organizationId: string, organizationZone: Promise<string>) {
  const where = {
    organizationId,
    deletedAt: null,
    status: "DRAFT",
    patient: { deletedAt: null },
  } satisfies Prisma.EncounterWhereInput;
  const [timeZone, total, rows] = await Promise.all([
    organizationZone,
    prisma.encounter.count({ where }),
    prisma.encounter.findMany({
      where,
      orderBy: [{ encounterDate: "asc" }, { id: "asc" }],
      take: LIST_LIMIT,
      select: {
        id: true,
        encounterDate: true,
        chiefComplaint: true,
        visitType: true,
        location,
        patient: patientName,
        provider: patientName,
      },
    }),
  ]);
  return {
    total,
    notes: rows.map(({ patient, provider, location, encounterDate, ...row }) => ({
      ...row,
      visitDate: encounterDate.toISOString(),
      timeZone: location.timezone ?? timeZone,
      patient: { id: patient.id, name: personName(patient) },
      provider: personName(provider),
    })),
  };
}

/** Open requests and approvals about to end: payer questions first, then the soonest to expire, then the longest waiting. */
async function loadPriorAuths(organizationId: string, organizationZone: Promise<string>) {
  const today = todayIn(await organizationZone);
  const base = { organizationId, deletedAt: null, patient: { deletedAt: null } } satisfies Prisma.PriorAuthorizationWhereInput;
  const needInfo = { ...base, status: "PENDING_INFO" } satisfies Prisma.PriorAuthorizationWhereInput;
  const submitted = { ...base, status: "SUBMITTED" } satisfies Prisma.PriorAuthorizationWhereInput;
  const expiring = {
    ...base,
    status: "APPROVED",
    // The expiration date is the last valid day, so one ending today still counts.
    expirationDate: { gte: new Date(`${today}T00:00:00Z`), lte: new Date(`${addDays(today, EXPIRING_DAYS)}T00:00:00Z`) },
  } satisfies Prisma.PriorAuthorizationWhereInput;
  const find = (
    where: Prisma.PriorAuthorizationWhereInput,
    orderBy: Prisma.PriorAuthorizationOrderByWithRelationInput,
  ) =>
    prisma.priorAuthorization.findMany({
      where,
      orderBy: [orderBy, { id: "asc" }],
      take: LIST_LIMIT,
      select: {
        id: true,
        status: true,
        serviceDescription: true,
        payerNameSnapshot: true,
        expirationDate: true,
        patient: patientName,
      },
    });
  const [needInfoCount, submittedCount, expiringCount, ...lists] = await Promise.all([
    prisma.priorAuthorization.count({ where: needInfo }),
    prisma.priorAuthorization.count({ where: submitted }),
    prisma.priorAuthorization.count({ where: expiring }),
    find(needInfo, { submittedAt: "asc" }),
    find(expiring, { expirationDate: "asc" }),
    find(submitted, { submittedAt: "asc" }),
  ]);
  return {
    needInfo: needInfoCount,
    submitted: submittedCount,
    total: needInfoCount + submittedCount + expiringCount,
    requests: lists
      .flat()
      .slice(0, LIST_LIMIT)
      .map(({ patient, ...row }) => ({ ...row, patient: { id: patient.id, name: personName(patient) } })),
  };
}

/** Unreviewed documents, oldest upload first. Insurance cards and consent forms are not clinical. */
async function loadDocuments(organizationId: string) {
  const where = {
    organizationId,
    deletedAt: null,
    reviewedAt: null,
    category: { notIn: ["INSURANCE_CARD", "CONSENT_FORM"] },
    patient: { deletedAt: null },
  } satisfies Prisma.PatientDocumentWhereInput;
  const [total, rows] = await Promise.all([
    prisma.patientDocument.count({ where }),
    prisma.patientDocument.findMany({
      where,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: LIST_LIMIT,
      select: { id: true, title: true, category: true, documentDate: true, patient: patientName },
    }),
  ]);
  return {
    total,
    documents: rows.map(({ patient, ...row }) => ({ ...row, patient: { id: patient.id, name: personName(patient) } })),
  };
}

/** Denied claims, longest waiting first. Names read "Last, First", as on the Billing page. */
async function loadDeniedClaims(organizationId: string) {
  const where = { organizationId, deletedAt: null, status: "DENIED" } satisfies Prisma.SuperbillWhereInput;
  const [total, rows] = await Promise.all([
    prisma.superbill.count({ where }),
    prisma.superbill.findMany({
      where,
      orderBy: [{ submittedAt: "asc" }, { id: "asc" }],
      take: LIST_LIMIT,
      select: {
        id: true,
        claimNumber: true,
        payerNameSnapshot: true,
        denialReason: true,
        balanceDueCents: true,
        patient: { select: { firstName: true, lastName: true } },
      },
    }),
  ]);
  return {
    total,
    claims: rows.map(({ patient, ...row }) => ({ ...row, patient: `${patient.lastName}, ${patient.firstName}` })),
  };
}

/** Sections the user may not see are null, and their queries never run. */
export async function loadDashboard({ organizationId, userId }: Session, permissions: ReadonlySet<string>) {
  const canOpenChart = permissions.has(VIEW_PATIENTS);
  const canBill = permissions.has(VIEW_BILLING);
  const notes = getNoteAccess(permissions);
  const zone = getOrganizationTimezone(organizationId);
  const [timeZone, schedule, readyPatients, labs, draftNotes, priorAuths, documents, totals, ready, denied] = await Promise.all([
    zone,
    permissions.has(VIEW_SCHEDULE) ? loadToday(organizationId) : null,
    // For staff who write notes: they see the patients next.
    permissions.has(VIEW_SCHEDULE) && notes.canEdit
      ? getLocationAccess(userId, organizationId).then((access) => loadReadyPatients(organizationId, userId, access))
      : null,
    notes.canView ? loadLabs(organizationId) : null,
    // Drafts are visible only to people who can write notes.
    notes.canEdit ? loadDraftNotes(organizationId, zone) : null,
    canOpenChart ? loadPriorAuths(organizationId, zone) : null,
    canOpenChart ? loadDocuments(organizationId) : null,
    canBill ? loadBillingTotals(organizationId) : null,
    canBill ? listReadyVisits(organizationId) : null,
    canBill ? loadDeniedClaims(organizationId) : null,
  ]);
  return {
    today: todayIn(timeZone),
    loadedAt: new Date().toISOString(),
    canOpenChart,
    schedule,
    readyPatients,
    labs,
    draftNotes,
    priorAuths,
    documents,
    billing:
      totals && ready && denied
        ? { balanceDueCents: totals.balanceDueCents, ready: { ...ready, visits: ready.visits.slice(0, LIST_LIMIT) }, denied }
        : null,
  };
}

export type DashboardData = Awaited<ReturnType<typeof loadDashboard>>;
