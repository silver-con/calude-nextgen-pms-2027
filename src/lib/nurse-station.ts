// The Nurse Station's queues. Every query is limited to the session's
// organization and to the locations the user may use.
import "server-only";
import type { Prisma } from "@/app/generated/prisma/client";
import { addDays, IN_CLINIC, intakeStart, needsRoom } from "./appointment-format";
import { getScheduleAccess, listScheduleLocations, loadRoomBoard, VIEW_SCHEDULE } from "./appointments";
import { recordAuditLog } from "./audit";
import { getEffectivePermissions, type Session } from "./auth";
import { localDateTimeIn, zonedTimeToUtc } from "./clinical-input";
import { COMPLETE_TASKS } from "./encounter-tasks";
import { canUseLocation, getLocationAccess } from "./location-access";
import { formatAge, todayIn } from "./patient-format";
import { getOrganizationTimezone } from "./patients";
import { prisma } from "./prisma";
import { NURSE_STATION_PERMISSIONS, type NurseAccess, type NurseStation, OPEN_TASK } from "./task-format";

const personName = (person: { firstName: string; lastName: string }) => `${person.firstName} ${person.lastName}`;

export const canOpenNurseStation = (permissions: ReadonlySet<string>) =>
  NURSE_STATION_PERMISSIONS.some((key) => permissions.has(key));

export function getNurseAccess(permissions: ReadonlySet<string>): NurseAccess {
  const { canRoom, canManage, canOpenChart } = getScheduleAccess(permissions);
  return { canComplete: permissions.has(COMPLETE_TASKS), canRoom, canManage, canOpenChart };
}

/** Fresh queues after a save or a timed update. Not a new VIEW: the user already had the page open. */
export async function loadNurseStation({ userId, organizationId }: Session): Promise<NurseStation> {
  const [permissions, access, allLocations, timeZone] = await Promise.all([
    getEffectivePermissions(userId, organizationId),
    getLocationAccess(userId, organizationId),
    listScheduleLocations(organizationId),
    getOrganizationTimezone(organizationId),
  ]);
  const locations = allLocations.filter(({ id }) => canUseLocation(access, id));
  const byId = new Map(locations.map((location) => [location.id, location]));
  const ids = [...byId.keys()];
  const otherDay = (date: Date, zone: string) => {
    const day = localDateTimeIn(zone, date).slice(0, 10);
    return day === todayIn(zone) ? null : day;
  };

  // Today at each location's own midnight, plus any visit still open from another day.
  const windows = [...new Set(locations.map((location) => location.timeZone))].map(
    (zone): Prisma.AppointmentWhereInput => {
      const today = todayIn(zone);
      return {
        locationId: { in: locations.filter((location) => location.timeZone === zone).map(({ id }) => id) },
        status: { notIn: ["CANCELLED", "NO_SHOW"] },
        startTime: {
          gte: zonedTimeToUtc(`${today}T00:00`, zone) as Date,
          lt: zonedTimeToUtc(`${addDays(today, 1)}T00:00`, zone) as Date,
        },
      };
    },
  );
  const name = { select: { firstName: true, lastName: true } };
  const [tasks, visits, board] = await Promise.all([
    prisma.encounterTask.findMany({
      where: {
        organizationId,
        deletedAt: null,
        status: { in: OPEN_TASK },
        patient: { deletedAt: null },
        encounter: {
          deletedAt: null,
          // The visit's location. A note without a visit has its own.
          OR: [
            { appointment: { is: { deletedAt: null, locationId: { in: ids } } } },
            { locationId: { in: ids }, OR: [{ appointment: null }, { appointment: { is: { deletedAt: { not: null } } } }] },
          ],
        },
      },
      // STAT first, then the longest waiting.
      orderBy: [{ priority: "desc" }, { createdAt: "asc" }, { id: "asc" }],
      select: {
        id: true,
        taskType: true,
        title: true,
        instructions: true,
        priority: true,
        createdAt: true,
        orderedBy: name,
        assignedNurse: name,
        patient: { select: { id: true, firstName: true, lastName: true, mrn: true } },
        encounter: {
          select: {
            locationId: true,
            encounterDate: true,
            appointment: { select: { status: true, roomNumber: true, locationId: true, deletedAt: true } },
          },
        },
      },
    }),
    permissions.has(VIEW_SCHEDULE)
      ? prisma.appointment.findMany({
          where: {
            organizationId,
            deletedAt: null,
            OR: [...windows, { locationId: { in: ids }, status: { in: IN_CLINIC } }],
          },
          orderBy: [{ startTime: "asc" }, { id: "asc" }],
          select: {
            id: true,
            startTime: true,
            visitType: true,
            reasonForVisit: true,
            status: true,
            roomId: true,
            roomNumber: true,
            checkedInAt: true,
            statusChangedAt: true,
            updatedAt: true,
            locationId: true,
            provider: name,
            patient: { select: { id: true, firstName: true, lastName: true, mrn: true, dateOfBirth: true } },
          },
        })
      : null,
    permissions.has(VIEW_SCHEDULE) ? loadRoomBoard(organizationId, ids) : null,
  ]);

  // Only patients still in intake need the check.
  const intake = (visits ?? []).filter(({ status }) => status === "CHECKED_IN" || status === "IN_ROOM");
  const vitals =
    intake.length > 0
      ? await prisma.patientVital.groupBy({
          by: ["patientId"],
          where: { organizationId, deletedAt: null, patientId: { in: intake.map(({ patient }) => patient.id) } },
          _max: { recordedAt: true },
        })
      : [];
  const lastVitals = new Map(vitals.map(({ patientId, _max }) => [patientId, _max.recordedAt]));

  return {
    loadedAt: new Date().toISOString(),
    timeZone,
    locations: locations
      .filter(({ id, isOpen }) => isOpen || visits?.some((visit) => visit.locationId === id))
      .map(({ id, name, isTelehealth }) => ({ id, name, isTelehealth })),
    board,
    tasks: tasks.map(({ createdAt, orderedBy, assignedNurse, patient, encounter, ...task }) => {
      const visit = encounter.appointment?.deletedAt === null ? encounter.appointment : null;
      const location = byId.get(visit?.locationId ?? encounter.locationId)!;
      return {
        ...task,
        orderedBy: personName(orderedBy),
        orderedAt: createdAt.toISOString(),
        timeZone: location.timeZone,
        otherDay: otherDay(encounter.encounterDate, location.timeZone),
        locationId: location.id,
        patient: { id: patient.id, name: personName(patient), mrn: patient.mrn },
        assignedTo: assignedNurse && personName(assignedNurse),
        visit: visit && { status: visit.status, roomNumber: needsRoom(visit.status) ? visit.roomNumber : null },
      };
    }),
    visits:
      visits?.map(({ locationId, startTime, checkedInAt, statusChangedAt, updatedAt, patient, provider, ...visit }) => {
        const { timeZone: zone, id, name, isTelehealth } = byId.get(locationId)!;
        return {
          ...visit,
          // Before rooming it is only a plan.
          roomNumber: needsRoom(visit.status) ? visit.roomNumber : null,
          startTime: startTime.toISOString(),
          timeZone: zone,
          otherDay: otherDay(startTime, zone),
          isTelehealth: visit.visitType === "TELEHEALTH" || isTelehealth,
          checkedInAt: checkedInAt?.toISOString() ?? null,
          statusChangedAt: statusChangedAt?.toISOString() ?? null,
          hasVitals: checkedInAt !== null && (lastVitals.get(patient.id) ?? new Date(0)) >= intakeStart(checkedInAt),
          updatedAt: updatedAt.toISOString(),
          patient: {
            id: patient.id,
            name: personName(patient),
            mrn: patient.mrn,
            age: formatAge(patient.dateOfBirth, todayIn(zone)),
          },
          provider: personName(provider),
          location: { id, name, isTelehealth },
        };
      }) ?? null,
  };
}

/** Loads the queues for the page and records the HIPAA VIEW entry for them. */
export async function openNurseStation(session: Session): Promise<NurseStation> {
  const today = todayIn(await getOrganizationTimezone(session.organizationId));
  await recordAuditLog({ action: "VIEW", resourceType: "NurseStation", resourceId: today }, { session });
  return loadNurseStation(session);
}
