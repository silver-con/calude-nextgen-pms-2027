// The clinic schedule. Every query is limited to the session's organization.
// Every change re-checks permissions and is saved in one transaction with its
// AuditLog row. The database blocks double-booking (exclusion constraints);
// this file turns that into a plain message.
import "server-only";
import type { Appointment, Prisma } from "@/app/generated/prisma/client";
import {
  addDays,
  type AppointmentItem,
  canCancel,
  canMarkNoShow,
  canStartNote,
  DURATIONS,
  editMode,
  formatLocalTime,
  formatTime,
  NEXT_STEP,
  previousStatus,
  type SavedDay,
  type ScheduleAccess,
  type ScheduleDay,
  type ScheduleQuery,
  type SlotWarnings,
  type StatusChange,
} from "./appointment-format";
import type { BookingInput, DetailsInput, RescheduleInput, SlotInput } from "./appointment-input";
import { recordAuditLog } from "./audit";
import { ForbiddenError, getEffectivePermissions, type Session } from "./auth";
import { audit, ClinicalInputError, diff, withPatientLock } from "./clinical";
import { localDateTimeIn, zonedTimeToUtc } from "./clinical-input";
import { checkHeader, createDraft, getNoteAccess } from "./encounters";
import { formatAge, todayIn } from "./patient-format";
import { getOrganizationTimezone, VIEW_PATIENTS } from "./patients";
import { type DbClient, prisma } from "./prisma";

export const VIEW_SCHEDULE = "schedule.view";
export const MANAGE_SCHEDULE = "schedule.manage";

const RESOURCE = "Appointment";
const UUID_PATTERN = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const NOT_FOUND = "Appointment not found.";
const STALE_MESSAGE = "Someone else changed this appointment. Refresh the schedule to see the latest version.";

type Tx = Prisma.TransactionClient;

const personName = (user: { firstName: string; lastName: string }) => `${user.firstName} ${user.lastName}`;

export function getScheduleAccess(permissions: ReadonlySet<string>): ScheduleAccess {
  const notes = getNoteAccess(permissions);
  return {
    canManage: permissions.has(VIEW_SCHEDULE) && permissions.has(MANAGE_SCHEDULE),
    canOpenChart: permissions.has(VIEW_PATIENTS),
    canViewNotes: notes.canView,
    canEditNotes: notes.canEdit,
  };
}

// ─── Loading ────────────────────────────────────────────────

/** Every location, including closed ones, with the time zone its schedule uses. */
export async function listScheduleLocations(organizationId: string, db: DbClient = prisma) {
  const [fallback, locations] = await Promise.all([
    getOrganizationTimezone(organizationId),
    db.clinicLocation.findMany({
      where: { organizationId },
      orderBy: [{ name: "asc" }, { id: "asc" }],
      select: { id: true, name: true, timezone: true, isActive: true, deletedAt: true },
    }),
  ]);
  return locations.map(({ id, name, timezone, isActive, deletedAt }) => ({
    id,
    name,
    timeZone: timezone ?? fallback,
    isOpen: isActive && !deletedAt,
  }));
}

type Rule = { providerId: string; locationId: string; dayOfWeek: number; startTimeLocal: string; endTimeLocal: string };

const dayOfWeek = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();
const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

/**
 * Whether any part of a visit falls outside the provider's weekly hours at that
 * location. A provider with no hours set up at all is never flagged.
 */
function isOutsideHours(rules: Rule[], slot: SlotInput): boolean {
  const own = rules.filter(({ providerId }) => providerId === slot.providerId);
  if (own.length === 0) return false;
  const start = toMinutes(slot.time);
  const end = start + slot.durationMinutes;
  let covered = start;
  // Sorted, so back-to-back blocks (morning, afternoon) count as one.
  for (const rule of own
    .filter((item) => item.locationId === slot.locationId && item.dayOfWeek === dayOfWeek(slot.date))
    .sort((a, b) => a.startTimeLocal.localeCompare(b.startTimeLocal))) {
    if (toMinutes(rule.startTimeLocal) <= covered) covered = Math.max(covered, toMinutes(rule.endTimeLocal));
  }
  return covered < end;
}

const liveRules = (organizationId: string) => ({ organizationId, isActive: true, deletedAt: null });

/** One day's appointments and clinic hours. Records nothing: openSchedule records the VIEW. */
async function loadDay(
  organizationId: string,
  query: ScheduleQuery,
  access: ScheduleAccess,
): Promise<ScheduleDay> {
  const { date, providerId, locationId } = query;
  const allLocations = await listScheduleLocations(organizationId);
  const locations = allLocations.filter(({ id }) => !locationId || id === locationId);
  const locationById = new Map(locations.map((location) => [location.id, location]));

  // A day starts and ends at the location's own midnight.
  const zones = [...new Set(locations.map(({ timeZone }) => timeZone))];
  const windows = zones.map((timeZone): Prisma.AppointmentWhereInput => ({
    locationId: { in: locations.filter((location) => location.timeZone === timeZone).map(({ id }) => id) },
    startTime: {
      gte: zonedTimeToUtc(`${date}T00:00`, timeZone) as Date,
      lt: zonedTimeToUtc(`${addDays(date, 1)}T00:00`, timeZone) as Date,
    },
  }));
  const name = { select: { id: true, firstName: true, lastName: true } };
  const [rows, rules] = await Promise.all([
    prisma.appointment.findMany({
      where: { organizationId, deletedAt: null, providerId: providerId || undefined, OR: windows },
      orderBy: [{ startTime: "asc" }, { id: "asc" }],
      include: {
        patient: { select: { id: true, firstName: true, lastName: true, mrn: true, dateOfBirth: true } },
        provider: name,
        encounter: { select: { id: true, status: true, deletedAt: true } },
      },
    }),
    prisma.providerScheduleRule.findMany({
      where: { ...liveRules(organizationId), providerId: providerId || undefined },
      orderBy: [{ startTimeLocal: "asc" }, { id: "asc" }],
      include: { provider: name },
    }),
  ]);

  const appointments = rows.map((row): AppointmentItem => {
    const location = locationById.get(row.locationId)!;
    const { timeZone } = location;
    const [localDate, time] = localDateTimeIn(timeZone, row.startTime).split("T");
    const note = row.encounter;
    const canOpenNote =
      note !== null && !note.deletedAt && access.canViewNotes && (note.status !== "DRAFT" || access.canEditNotes);
    return {
      id: row.id,
      startTime: row.startTime.toISOString(),
      endTime: row.endTime.toISOString(),
      date: localDate,
      time,
      timeZone,
      durationMinutes: row.durationMinutes,
      visitType: row.visitType,
      reasonForVisit: row.reasonForVisit,
      roomNumber: row.roomNumber,
      status: row.status,
      checkedInAt: row.checkedInAt?.toISOString() ?? null,
      cancellationReason: row.cancellationReason,
      updatedAt: row.updatedAt.toISOString(),
      patient: {
        id: row.patient.id,
        name: personName(row.patient),
        mrn: row.patient.mrn,
        age: formatAge(row.patient.dateOfBirth, todayIn(timeZone)),
      },
      provider: { id: row.provider.id, name: personName(row.provider) },
      location: { id: location.id, name: location.name },
      outsideHours:
        row.status !== "CANCELLED" &&
        row.status !== "NO_SHOW" &&
        isOutsideHours(rules, {
          providerId: row.providerId,
          locationId: row.locationId,
          date: localDate,
          time,
          durationMinutes: row.durationMinutes,
        }),
      hasNote: note !== null,
      noteId: canOpenNote ? note.id : null,
    };
  });

  const hours = rules
    .filter((rule) => rule.dayOfWeek === dayOfWeek(date) && locationById.has(rule.locationId))
    .map((rule) => ({
      id: rule.id,
      providerId: rule.providerId,
      provider: personName(rule.provider),
      location: locationById.get(rule.locationId)!.name,
      start: rule.startTimeLocal,
      end: rule.endTimeLocal,
    }));
  return { date, appointments, hours };
}

/** Loads a day for the page and records the HIPAA VIEW entry for it. */
export async function openSchedule(session: Session, query: ScheduleQuery, access: ScheduleAccess) {
  await recordAuditLog({ action: "VIEW", resourceType: "Schedule", resourceId: query.date }, { session });
  return loadDay(session.organizationId, query, access);
}

/** The day on screen after a save. Not a new VIEW: the user already had it open. */
export async function reloadDay(session: Session, query: ScheduleQuery, savedDate: string): Promise<SavedDay> {
  const permissions = await getEffectivePermissions(session.userId, session.organizationId);
  return { day: await loadDay(session.organizationId, query, getScheduleAccess(permissions)), savedDate };
}

// ─── Booking checks ─────────────────────────────────────────

async function resolveSlot(db: DbClient, organizationId: string, slot: SlotInput) {
  const locations = await listScheduleLocations(organizationId, db);
  const location = locations.find(({ id }) => id === slot.locationId);
  if (!location) throw new ClinicalInputError("Choose a location from the list.", "locationId");
  const { timeZone } = location;
  const local = `${slot.date}T${slot.time}`;
  const startTime = zonedTimeToUtc(local, timeZone);
  if (!startTime || localDateTimeIn(timeZone, startTime) !== local) {
    throw new ClinicalInputError("That time is skipped on this day because the clocks change. Choose another time.", "time");
  }
  return { startTime, endTime: new Date(startTime.getTime() + slot.durationMinutes * 60_000), timeZone };
}

/** Soft warnings while booking. None of these block a save, and none name a patient. */
export async function checkSlot(
  session: Session,
  slot: SlotInput,
  roomNumber: string | null,
  excludeId: string | null,
): Promise<SlotWarnings> {
  const { organizationId } = session;
  const { startTime, endTime, timeZone } = await resolveSlot(prisma, organizationId, slot);
  const [rules, provider, roomInUse] = await Promise.all([
    prisma.providerScheduleRule.findMany({ where: { ...liveRules(organizationId), providerId: slot.providerId } }),
    prisma.user.findFirst({
      where: { organizationId, id: slot.providerId },
      select: { firstName: true, lastName: true },
    }),
    roomNumber
      ? prisma.appointment.findFirst({
          where: {
            organizationId,
            deletedAt: null,
            locationId: slot.locationId,
            roomNumber: { equals: roomNumber.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" },
            status: { notIn: ["CANCELLED", "NO_SHOW", "COMPLETED"] },
            startTime: { lt: endTime },
            endTime: { gt: startTime },
            id: excludeId ? { not: excludeId } : undefined,
          },
          orderBy: { startTime: "asc" },
          select: { roomNumber: true, startTime: true, endTime: true },
        })
      : null,
  ]);

  const warnings: SlotWarnings = [];
  if (roomInUse) warnings.push(`${roomInUse.roomNumber} is already in use ${timeRange(roomInUse, timeZone)}.`);
  if (provider && isOutsideHours(rules, slot)) {
    const today = rules
      .filter((rule) => rule.dayOfWeek === dayOfWeek(slot.date) && rule.locationId === slot.locationId)
      .sort((a, b) => a.startTimeLocal.localeCompare(b.startTimeLocal))
      .map((rule) => `${formatLocalTime(rule.startTimeLocal)} – ${formatLocalTime(rule.endTimeLocal)}`);
    warnings.push(
      `Outside ${personName(provider)}'s clinic hours (${today.length > 0 ? today.join(", ") : "none on this day"}).`,
    );
  }
  if (!excludeId && startTime.getTime() < Date.now()) warnings.push("This time has already passed.");
  return warnings;
}

const timeRange = ({ startTime, endTime }: { startTime: Date; endTime: Date }, timeZone: string) =>
  `from ${formatTime(startTime.toISOString(), timeZone)} to ${formatTime(endTime.toISOString(), timeZone)}`;

/** Everything Prisma reports about an error, to look for a constraint name in. */
function errorText(error: unknown): string {
  if (!(error instanceof Error)) return "";
  const { code, meta } = error as { code?: string; meta?: unknown };
  return [code, error.message, JSON.stringify(meta ?? null), errorText(error.cause)].join(" ");
}

type Overlap = { organizationId: string; id: string | null; patientId: string; providerId: string; startTime: Date; endTime: Date; timeZone: string };

/** Runs a save. If the double-booking rule rejects it, says which visit is in the way. */
async function withOverlapCheck<T>(target: () => Overlap | null, save: () => Promise<T>): Promise<T> {
  try {
    return await save();
  } catch (error) {
    const text = errorText(error);
    // Two people booking the same moment can also end as a deadlock or write conflict.
    if (/P2034|40P01/.test(text)) {
      throw new ClinicalInputError("Someone else was saving at the same moment. Please try again.");
    }
    const byProvider = text.includes("Appointment_provider_no_overlap");
    const slot = target();
    if (!slot || (!byProvider && !text.includes("Appointment_patient_no_overlap"))) throw error;

    const { organizationId, id, startTime, endTime, timeZone } = slot;
    const conflict = await prisma.appointment.findFirst({
      where: {
        organizationId,
        deletedAt: null,
        ...(byProvider ? { providerId: slot.providerId } : { patientId: slot.patientId }),
        id: id ? { not: id } : undefined,
        status: { notIn: ["CANCELLED", "NO_SHOW"] },
        startTime: { lt: endTime },
        endTime: { gt: startTime },
      },
      orderBy: { startTime: "asc" },
      select: { startTime: true, endTime: true },
    });
    const provider = byProvider
      ? await prisma.user.findFirst({
          where: { organizationId, id: slot.providerId },
          select: { firstName: true, lastName: true },
        })
      : null;
    const who = byProvider ? (provider ? personName(provider) : "This provider") : "This patient";
    const when = conflict ? timeRange(conflict, timeZone) : "at that time";
    throw new ClinicalInputError(`${who} already has an appointment ${when}. Choose another time.`, "time");
  }
}

// ─── Saving ─────────────────────────────────────────────────

/** Reads permissions inside the transaction, so a revoked permission stops the save. */
async function requireManage(tx: Tx, session: Session) {
  const permissions = await getEffectivePermissions(session.userId, session.organizationId, tx);
  for (const key of [VIEW_SCHEDULE, MANAGE_SCHEDULE]) if (!permissions.has(key)) throw new ForbiddenError(key);
}

/** Locks the appointment, so two people can't change it at once. */
async function lockAppointment(tx: Tx, organizationId: string, id: string): Promise<Appointment> {
  if (!UUID_PATTERN.test(id)) throw new ClinicalInputError(NOT_FOUND);
  await tx.$queryRaw`
    SELECT "id" FROM "Appointment"
    WHERE "organizationId" = ${organizationId}::uuid AND "id" = ${id}::uuid
    FOR UPDATE`;
  const current = await tx.appointment.findFirst({ where: { organizationId, id, deletedAt: null } });
  if (!current) throw new ClinicalInputError(NOT_FOUND);
  return current;
}

type AuditedFields = Pick<
  Appointment,
  | "providerId"
  | "locationId"
  | "startTime"
  | "endTime"
  | "durationMinutes"
  | "visitType"
  | "reasonForVisit"
  | "roomNumber"
  | "status"
  | "checkedInAt"
  | "cancellationReason"
  | "encounterId"
>;

const snapshot = (row: AuditedFields) => ({
  providerId: row.providerId,
  locationId: row.locationId,
  startTime: row.startTime.toISOString(),
  endTime: row.endTime.toISOString(),
  durationMinutes: row.durationMinutes,
  visitType: row.visitType,
  reasonForVisit: row.reasonForVisit,
  roomNumber: row.roomNumber,
  status: row.status,
  checkedInAt: row.checkedInAt?.toISOString() ?? null,
  cancellationReason: row.cancellationReason,
  encounterId: row.encounterId,
});

/** Saves only what changed, with its UPDATE entry. Saving no change records nothing. */
async function applyChange(tx: Tx, session: Session, current: Appointment, data: Partial<AuditedFields>) {
  const { organizationId } = session;
  const { keys, changes } = diff(snapshot(current), snapshot({ ...current, ...data }));
  if (keys.length === 0) return;
  await tx.appointment.update({ where: { organizationId_id: { organizationId, id: current.id } }, data });
  await audit(tx, session, "UPDATE", RESOURCE, current.id, changes);
}

export async function bookAppointment(session: Session, input: BookingInput) {
  const { organizationId } = session;
  const { patientId, date, time, ...fields } = input;
  if (!DURATIONS.includes(input.durationMinutes)) {
    throw new ClinicalInputError("Choose a duration from the list.", "durationMinutes");
  }
  const { startTime, endTime, timeZone } = await resolveSlot(prisma, organizationId, input);
  const { providerId } = input;

  return withOverlapCheck(
    () => ({ organizationId, id: null, patientId, providerId, startTime, endTime, timeZone }),
    () =>
      prisma.$transaction(async (tx) => {
        await requireManage(tx, session);
        await checkHeader(tx, organizationId, input);
        const patient = await tx.patient.findFirst({
          where: { organizationId, id: patientId, isActive: true, deletedAt: null },
          select: { firstName: true, lastName: true },
        });
        if (!patient) throw new ClinicalInputError("Choose an active patient from the search results.", "patientId");

        const row = await tx.appointment.create({
          data: { organizationId, patientId, ...fields, startTime, endTime, createdByUserId: session.userId },
        });
        await audit(tx, session, "CREATE", RESOURCE, row.id, { before: null, after: { patientId, ...snapshot(row) } });
        return {
          savedDate: date,
          notice: `Booked ${personName(patient)} for ${formatLocalTime(time)}.`,
        };
      }),
  );
}

function checkCurrent(current: Appointment, expectedUpdatedAt: string) {
  if (current.updatedAt.toISOString() !== expectedUpdatedAt) throw new ClinicalInputError(STALE_MESSAGE);
}

export async function rescheduleAppointment(
  session: Session,
  id: string,
  expectedUpdatedAt: string,
  input: RescheduleInput,
) {
  const { organizationId } = session;
  const { providerId, locationId, durationMinutes, visitType, roomNumber, reasonForVisit } = input;
  const fields = { providerId, locationId, durationMinutes, visitType, roomNumber, reasonForVisit };
  const { startTime, endTime, timeZone } = await resolveSlot(prisma, organizationId, input);
  let patientId = "";

  return withOverlapCheck(
    () => ({ organizationId, id, patientId, providerId: input.providerId, startTime, endTime, timeZone }),
    () =>
      prisma.$transaction(async (tx) => {
        await requireManage(tx, session);
        const current = await lockAppointment(tx, organizationId, id);
        patientId = current.patientId;
        checkCurrent(current, expectedUpdatedAt);
        if (editMode(current.status) !== "reschedule") {
          throw new ClinicalInputError("Only appointments that haven't been checked in can be rescheduled.");
        }
        if (!DURATIONS.includes(input.durationMinutes) && input.durationMinutes !== current.durationMinutes) {
          throw new ClinicalInputError("Choose a duration from the list.", "durationMinutes");
        }
        await checkHeader(tx, organizationId, input, current);
        await applyChange(tx, session, current, { ...fields, startTime, endTime });
        return { savedDate: input.date, notice: "Appointment updated." };
      }),
  );
}

/** After check-in only the room and the reason can change. */
export async function updateDetails(session: Session, id: string, expectedUpdatedAt: string, input: DetailsInput) {
  await prisma.$transaction(async (tx) => {
    await requireManage(tx, session);
    const current = await lockAppointment(tx, session.organizationId, id);
    checkCurrent(current, expectedUpdatedAt);
    if (editMode(current.status) === null) {
      throw new ClinicalInputError("This visit is closed. Undo its status first to change it.");
    }
    await applyChange(tx, session, current, input);
  });
}

function statusUpdate(current: Appointment, change: StatusChange, reason: string | null): Partial<AuditedFields> {
  const { status } = current;
  switch (change) {
    case "advance": {
      const step = NEXT_STEP[status];
      if (!step) break;
      return { status: step.to, ...(step.to === "CHECKED_IN" ? { checkedInAt: new Date() } : {}) };
    }
    case "undo": {
      const to = previousStatus(status, current.checkedInAt !== null);
      if (!to) break;
      if (status === "CHECKED_IN" && current.encounterId) {
        throw new ClinicalInputError("This check-in can't be undone because a SOAP note is linked to the visit.");
      }
      return { status: to, cancellationReason: null, ...(status === "CHECKED_IN" ? { checkedInAt: null } : {}) };
    }
    case "no-show":
      if (canMarkNoShow(status)) return { status: "NO_SHOW" };
      break;
    case "cancel":
      if (canCancel(status)) return { status: "CANCELLED", cancellationReason: reason };
  }
  throw new ClinicalInputError("That step isn't available for this appointment.");
}

export async function changeStatus(
  session: Session,
  id: string,
  expectedUpdatedAt: string,
  change: StatusChange,
  reason: string | null,
) {
  const { organizationId } = session;
  const timeZone = await getOrganizationTimezone(organizationId);
  let overlap: Overlap | null = null;
  // Restoring a cancelled or no-show visit can collide with a newer booking.
  await withOverlapCheck(
    () => overlap,
    () =>
      prisma.$transaction(async (tx) => {
        await requireManage(tx, session);
        const current = await lockAppointment(tx, organizationId, id);
        const { patientId, providerId, startTime, endTime } = current;
        overlap = { organizationId, id, patientId, providerId, startTime, endTime, timeZone };
        checkCurrent(current, expectedUpdatedAt);
        await applyChange(tx, session, current, statusUpdate(current, change, reason));
      }),
  );
}

/**
 * Opens the appointment's note, or starts a draft filled in from the
 * appointment and links it. The draft, the link and both audit entries are
 * saved together. Returns where to go.
 */
export async function openOrStartNote(session: Session, id: string) {
  const { organizationId } = session;
  const found = UUID_PATTERN.test(id)
    ? await prisma.appointment.findFirst({
        where: { organizationId, id, deletedAt: null },
        select: { patientId: true },
      })
    : null;
  if (!found) throw new ClinicalInputError(NOT_FOUND);
  const { patientId } = found;

  // The patient lock also checks soap.edit.
  const encounterId = await withPatientLock(session, patientId, async (tx) => {
    const permissions = await getEffectivePermissions(session.userId, organizationId, tx);
    if (!permissions.has(VIEW_SCHEDULE)) throw new ForbiddenError(VIEW_SCHEDULE);
    const current = await lockAppointment(tx, organizationId, id);
    // A second click, or a colleague, may have started it already.
    if (current.encounterId) return current.encounterId;
    if (!canStartNote(current.status)) {
      throw new ClinicalInputError("Check the patient in before starting the SOAP note.");
    }

    const { locationId, providerId, visitType, reasonForVisit, startTime } = current;
    const now = new Date();
    const draft = {
      // A note can't be dated in the future, e.g. when the patient is seen early.
      encounterDate: startTime < now ? startTime : now,
      locationId,
      providerId,
      visitType,
      chiefComplaint: reasonForVisit,
    };
    const newId = await createDraft(tx, session, patientId, draft, { locationId, providerId });
    await applyChange(tx, session, current, { encounterId: newId });
    return newId;
  });
  return `/patients/${patientId}/encounters/${encounterId}`;
}
