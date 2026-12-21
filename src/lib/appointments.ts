// The clinic schedule. Every query is limited to the session's organization.
// Every change re-checks permissions and is saved in one transaction with its
// AuditLog row. The database blocks double-booking (exclusion constraints);
// this file turns that into a plain message.
import "server-only";
import { type Appointment, Prisma } from "@/app/generated/prisma/client";
import {
  addDays,
  type AppointmentItem,
  canCancel,
  canMarkNoShow,
  canSkipToProvider,
  canStartNote,
  canStartTelehealth,
  DURATIONS,
  editMode,
  formatLocalTime,
  formatTime,
  intakeStart,
  isRoomingStep,
  needsRoom,
  nextStep,
  previousStatus,
  ROOMED,
  type RoomCard,
  type RoomChoice,
  type SavedDay,
  type ScheduleAccess,
  type ScheduleDay,
  type ScheduleQuery,
  type SlotWarnings,
  type StatusChange,
  TELEHEALTH_PRE_VISIT,
} from "./appointment-format";
import type { BookingInput, DetailsInput, RescheduleInput, SlotInput } from "./appointment-input";
import { recordAuditLog } from "./audit";
import { ForbiddenError, getEffectivePermissions, isDevAuthBypassEnabled, type Session } from "./auth";
import { audit, ClinicalInputError, diff, RECORD_CLINICAL, withPatientLock } from "./clinical";
import { localDateTimeIn, zonedTimeToUtc } from "./clinical-input";
import { type LocationAccess, canUseLocation, getLocationAccess } from "./location-access";
import { checkHeader, createDraft, getNoteAccess } from "./encounters";
import { formatAge, formatDate, todayIn } from "./patient-format";
import { getOrganizationTimezone, VIEW_PATIENTS } from "./patients";
import { type EligibilityResponse, paymentPath } from "./payment-format";
import { movePaymentLinks, withdrawPaymentLinks } from "./payment-links";
import { type DbClient, prisma } from "./prisma";
import { loadReadiness } from "./visit-readiness";

export const VIEW_SCHEDULE = "schedule.view";
export const MANAGE_SCHEDULE = "schedule.manage";
export const MANAGE_ROOMING = "rooming.manage";
export const COLLECT_PAYMENTS = "payments.collect";
/** Opens printed After-Visit Summaries without soap.view. */
export const PRINT_SUMMARY = "summary.print";
/** The same as VIEW_BILLING in billing.ts, which imports this file. */
const VIEW_CLAIMS = "billing.view";

const RESOURCE = "Appointment";
const UUID_PATTERN = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const NOT_FOUND = "Appointment not found.";
const STALE_MESSAGE = "Someone else changed this appointment. Refresh the schedule to see the latest version.";

type Tx = Prisma.TransactionClient;

const personName = (user: { firstName: string; lastName: string }) => `${user.firstName} ${user.lastName}`;

export function getScheduleAccess(permissions: ReadonlySet<string>): ScheduleAccess {
  const notes = getNoteAccess(permissions);
  const canView = permissions.has(VIEW_SCHEDULE);
  const canManage = canView && permissions.has(MANAGE_SCHEDULE);
  const canRoom = canManage || (canView && permissions.has(MANAGE_ROOMING));
  const canCollect = canView && permissions.has(COLLECT_PAYMENTS);
  return {
    canManage,
    canCheckIn: canManage && canCollect,
    canRoom,
    canVerify: canManage || canCollect,
    canVerifyTelehealth: canRoom || canCollect || (canView && permissions.has(RECORD_CLINICAL)),
    canCollect,
    canShareLinks: canRoom || canCollect,
    canSimulatePayment: isDevAuthBypassEnabled() && (canRoom || canCollect),
    canOpenChart: permissions.has(VIEW_PATIENTS),
    canViewNotes: notes.canView,
    canEditNotes: notes.canEdit,
    canPrintSummary: canPrintSummary(permissions),
    canViewBilling: permissions.has(VIEW_CLAIMS),
  };
}

export const canPrintSummary = (permissions: ReadonlySet<string>) =>
  permissions.has(VIEW_PATIENTS) && (getNoteAccess(permissions).canView || permissions.has(PRINT_SUMMARY));

// ─── Loading ────────────────────────────────────────────────

/** Every location, including closed ones, with the time zone its schedule uses. */
export async function listScheduleLocations(organizationId: string, db: DbClient = prisma) {
  const [fallback, locations] = await Promise.all([
    getOrganizationTimezone(organizationId),
    db.clinicLocation.findMany({
      where: { organizationId },
      orderBy: [{ name: "asc" }, { id: "asc" }],
      select: { id: true, name: true, timezone: true, type: true, isActive: true, deletedAt: true },
    }),
  ]);
  return locations.map(({ id, name, timezone, type, isActive, deletedAt }) => ({
    id,
    name,
    isTelehealth: type === "TELEHEALTH",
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

/** Every active room at these locations and who is in it now, on any day. */
export async function loadRoomBoard(organizationId: string, locationIds: string[]): Promise<RoomCard[]> {
  const name = { select: { firstName: true, lastName: true } };
  const rooms = await prisma.clinicRoom.findMany({
    where: { organizationId, locationId: { in: locationIds }, isActive: true, deletedAt: null },
    orderBy: [{ location: { name: "asc" } }, { name: "asc" }, { id: "asc" }],
    select: {
      id: true,
      name: true,
      roomType: true,
      location: { select: { id: true, name: true } },
      appointments: {
        where: { organizationId, deletedAt: null, status: { in: ROOMED } },
        orderBy: [{ startTime: "asc" }, { id: "asc" }],
        select: { id: true, status: true, roomedAt: true, checkedInAt: true, patient: name, provider: name },
      },
    },
  });
  return rooms.map(({ appointments, ...room }) => ({
    ...room,
    visits: appointments.map(({ id, status, roomedAt, checkedInAt, patient, provider }) => ({
      id,
      status,
      patient: personName(patient),
      provider: personName(provider),
      since: (roomedAt ?? checkedInAt)?.toISOString() ?? null,
    })),
  }));
}

/** One day's appointments and clinic hours. Records nothing: openSchedule records the VIEW. */
async function loadDay(
  organizationId: string,
  query: ScheduleQuery,
  access: ScheduleAccess,
  locationAccess: LocationAccess,
): Promise<ScheduleDay> {
  const { date, providerId, locationId } = query;
  // "All" means all the locations this user may use.
  const allLocations = (await listScheduleLocations(organizationId)).filter(({ id }) =>
    canUseLocation(locationAccess, id),
  );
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
  const isToday = date === todayIn(await getOrganizationTimezone(organizationId));
  const [rows, rules, rooms, board] = await Promise.all([
    prisma.appointment.findMany({
      where: { organizationId, deletedAt: null, providerId: providerId || undefined, OR: windows },
      orderBy: [{ startTime: "asc" }, { id: "asc" }],
      include: {
        patient: { select: { id: true, firstName: true, lastName: true, mrn: true, dateOfBirth: true } },
        provider: name,
        eligibilityCheckedBy: name,
        encounter: {
          select: {
            id: true,
            status: true,
            deletedAt: true,
            superbills: {
              where: { organizationId, deletedAt: null, status: { not: "VOID" } },
              take: 1,
              select: { id: true },
            },
          },
        },
        payments: {
          where: { organizationId, deletedAt: null, status: { in: ["PAID", "PENDING_LINK", "FAILED"] } },
          orderBy: { createdAt: "desc" },
          select: { status: true, paymentType: true, amountCents: true, paymentLinkToken: true, paymentLinkExpiresAt: true },
        },
      },
    }),
    prisma.providerScheduleRule.findMany({
      where: liveRules(organizationId),
      orderBy: [{ startTimeLocal: "asc" }, { id: "asc" }],
      include: { provider: name },
    }),
    prisma.clinicRoom.findMany({
      where: {
        organizationId,
        locationId: { in: allLocations.map(({ id }) => id) },
        isActive: true,
        deletedAt: null,
      },
      orderBy: [{ name: "asc" }, { id: "asc" }],
      select: { id: true, locationId: true, name: true },
    }),
    // Whatever the provider filter, so a room in use never looks free.
    isToday ? loadRoomBoard(organizationId, [...locationById.keys()]) : null,
  ]);
  const readiness = await loadReadiness(organizationId, rows, access);

  const appointments = rows.map((row): AppointmentItem => {
    const location = locationById.get(row.locationId)!;
    const { timeZone } = location;
    const [localDate, time] = localDateTimeIn(timeZone, row.startTime).split("T");
    const note = row.encounter;
    const link = row.payments.find(({ status }) => status !== "PAID");
    const canOpenNote =
      note !== null && !note.deletedAt && access.canViewNotes && (note.status !== "DRAFT" || access.canEditNotes);
    const isNoteSigned = note !== null && !note.deletedAt && note.status !== "DRAFT";
    const claimId = note?.superbills[0]?.id;
    const paid = (payments: typeof row.payments) =>
      payments.reduce((sum, { status, amountCents }) => sum + (status === "PAID" ? amountCents : 0), 0);
    // Money for an older balance doesn't pay today's copay.
    const paidToday = paid(row.payments.filter(({ paymentType }) => paymentType !== "PREVIOUS_BALANCE"));
    const payload = row.eligibilityPayload as EligibilityResponse | null;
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
      isTelehealth: row.visitType === "TELEHEALTH" || location.isTelehealth,
      roomId: row.roomId,
      roomNumber: row.roomNumber,
      paidCents: paid(row.payments),
      copayDueCents: access.canVerify ? Math.max((row.expectedCopayCents ?? 0) - paidToday, 0) : 0,
      paymentLink: link
        ? {
            path: access.canShareLinks && link.paymentLinkToken ? paymentPath(link.paymentLinkToken) : null,
            amountCents: link.amountCents,
            expiresAt: link.paymentLinkExpiresAt?.toISOString() ?? null,
            isExpired: link.paymentLinkExpiresAt !== null && link.paymentLinkExpiresAt.getTime() <= Date.now(),
          }
        : null,
      status: row.status,
      checkedInAt: row.checkedInAt?.toISOString() ?? null,
      statusChangedAt: row.statusChangedAt?.toISOString() ?? null,
      eligibilityStatus: row.eligibilityStatus,
      eligibility:
        row.eligibilityCheckedAt && row.eligibilityCheckedBy
          ? {
              checkedAt: row.eligibilityCheckedAt.toISOString(),
              checkedBy: personName(row.eligibilityCheckedBy),
              expectedCopayCents: row.expectedCopayCents,
              sandboxTrace: payload?.traceNumber ?? null,
            }
          : null,
      readiness: readiness.get(row.id)!,
      cancellationReason: row.cancellationReason,
      updatedAt: row.updatedAt.toISOString(),
      isToday: localDate === todayIn(timeZone),
      patient: {
        id: row.patient.id,
        name: personName(row.patient),
        mrn: row.patient.mrn,
        dob: formatDate(row.patient.dateOfBirth),
        age: formatAge(row.patient.dateOfBirth, todayIn(timeZone)),
      },
      provider: { id: row.provider.id, name: personName(row.provider) },
      location: { id: location.id, name: location.name, isTelehealth: location.isTelehealth },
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
      isNoteSigned,
      summaryHref:
        isNoteSigned && access.canPrintSummary ? `/patients/${row.patientId}/encounters/${note.id}/print` : null,
      receiptHref: access.canViewBilling && claimId ? `/billing/${claimId}/print` : null,
    };
  });

  const hours = rules
    .filter(
      (rule) =>
        rule.dayOfWeek === dayOfWeek(date) &&
        locationById.has(rule.locationId) &&
        (!providerId || rule.providerId === providerId),
    )
    .map((rule) => ({
      id: rule.id,
      providerId: rule.providerId,
      provider: personName(rule.provider),
      location: locationById.get(rule.locationId)!.name,
      start: rule.startTimeLocal,
      end: rule.endTimeLocal,
    }));
  // For the booking drawer, whatever the filters: every provider's week.
  const names = new Map(allLocations.map(({ id, name }) => [id, name]));
  const shifts = rules
    .filter((rule) => names.has(rule.locationId))
    .map((rule) => ({
      providerId: rule.providerId,
      locationId: rule.locationId,
      location: names.get(rule.locationId)!,
      dayOfWeek: rule.dayOfWeek,
      start: rule.startTimeLocal,
      end: rule.endTimeLocal,
    }));
  return { date, appointments, hours, shifts, rooms, board, loadedAt: new Date().toISOString() };
}

/** Loads a day for the page and records the HIPAA VIEW entry for it. */
export async function openSchedule(
  session: Session,
  query: ScheduleQuery,
  access: ScheduleAccess,
  locationAccess: LocationAccess,
) {
  await recordAuditLog({ action: "VIEW", resourceType: "Schedule", resourceId: query.date }, { session });
  return loadDay(session.organizationId, query, access, locationAccess);
}

/** The day on screen after a save. Not a new VIEW: the user already had it open. */
export async function reloadDay(session: Session, query: ScheduleQuery, savedDate: string): Promise<SavedDay> {
  const { userId, organizationId } = session;
  const [permissions, locationAccess] = await Promise.all([
    getEffectivePermissions(userId, organizationId),
    getLocationAccess(userId, organizationId),
  ]);
  return { day: await loadDay(organizationId, query, getScheduleAccess(permissions), locationAccess), savedDate };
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
  roomId: string | null,
  excludeId: string | null,
): Promise<SlotWarnings> {
  const { organizationId } = session;
  await requireLocation(prisma, session, slot.locationId);
  const { startTime, endTime, timeZone } = await resolveSlot(prisma, organizationId, slot);
  const [rules, provider, roomInUse] = await Promise.all([
    prisma.providerScheduleRule.findMany({ where: { ...liveRules(organizationId), providerId: slot.providerId } }),
    prisma.user.findFirst({
      where: { organizationId, id: slot.providerId },
      select: { firstName: true, lastName: true },
    }),
    roomId
      ? prisma.appointment.findFirst({
          where: {
            organizationId,
            deletedAt: null,
            locationId: slot.locationId,
            roomId,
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
export function errorText(error: unknown): string {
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
    if (text.includes("has an unpaid payment link")) {
      throw new ClinicalInputError("This telehealth visit can't be confirmed until its payment link is paid or withdrawn.");
    }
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
async function requireScheduleAccess(tx: Tx, session: Session, allowed: (access: ScheduleAccess) => boolean) {
  const access = getScheduleAccess(await getEffectivePermissions(session.userId, session.organizationId, tx));
  if (!allowed(access)) throw new ForbiddenError(MANAGE_SCHEDULE);
  return access;
}
const requireManage = (tx: Tx, session: Session) => requireScheduleAccess(tx, session, ({ canManage }) => canManage);

/** Staff limited to certain locations can only book there. */
async function requireLocation(db: DbClient, { userId, organizationId }: Session, locationId: string) {
  if (!canUseLocation(await getLocationAccess(userId, organizationId, db), locationId)) {
    throw new ClinicalInputError("You don't have access to this location.", "locationId");
  }
}

/**
 * Holds the location for the rest of the save, so an admin can't turn it off or
 * change its time zone in between. `slot` was worked out before the lock.
 */
async function holdLocation(tx: Tx, organizationId: string, slot: SlotInput, startTime: Date) {
  await tx.$queryRaw`
    SELECT "id" FROM "ClinicLocation"
    WHERE "organizationId" = ${organizationId}::uuid AND "id" = ${slot.locationId}::uuid
    FOR SHARE`;
  const now = await resolveSlot(tx, organizationId, slot);
  if (now.startTime.getTime() !== startTime.getTime()) {
    throw new ClinicalInputError("This location's time zone was just changed. Please try again.");
  }
}

/**
 * Locks the appointment, so two people can't change it at once. Refuses one at
 * a location this user can't use.
 */
export async function lockAppointment(tx: Tx, session: Session, id: string): Promise<Appointment> {
  const { userId, organizationId } = session;
  if (!UUID_PATTERN.test(id)) throw new ClinicalInputError(NOT_FOUND);
  await tx.$queryRaw`
    SELECT "id" FROM "Appointment"
    WHERE "organizationId" = ${organizationId}::uuid AND "id" = ${id}::uuid
    FOR UPDATE`;
  const current = await tx.appointment.findFirst({ where: { organizationId, id, deletedAt: null } });
  if (!current) throw new ClinicalInputError(NOT_FOUND);
  if (!canUseLocation(await getLocationAccess(userId, organizationId, tx), current.locationId)) {
    throw new ClinicalInputError("This appointment is at a location you don't have access to.");
  }
  return current;
}

/** Locks the visit for a save by staff who pass `allowed`. */
export function changeVisit<T>(
  session: Session,
  id: string,
  allowed: (access: ScheduleAccess) => boolean,
  work: (tx: Tx, visit: Appointment, isTelehealth: boolean, access: ScheduleAccess) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(async (tx) => {
    const access = await requireScheduleAccess(tx, session, allowed);
    const visit = await lockAppointment(tx, session, id);
    return work(tx, visit, await isTelehealthVisit(tx, session.organizationId, visit), access);
  });
}

export async function visitTimeZone(tx: Tx, { organizationId, locationId }: Appointment): Promise<string> {
  const location = await tx.clinicLocation.findFirst({ where: { organizationId, id: locationId }, select: { timezone: true } });
  return location?.timezone ?? getOrganizationTimezone(organizationId);
}

// ─── Rooms ──────────────────────────────────────────────────

const CHOOSE_ROOM = "Choose a room before moving the patient.";

/**
 * Checks the chosen room. The database keeps roomNumber as the room's name.
 * Rooms typed as free text before real rooms existed stay until one is chosen.
 */
async function resolveRoom(
  tx: Tx,
  organizationId: string,
  visit: Pick<Appointment, "locationId" | "status"> & { roomId: string | null; isTelehealth: boolean },
  current?: Appointment,
): Promise<{ roomId: string | null; roomNumber: string | null }> {
  const { locationId, roomId } = visit;
  if (visit.isTelehealth) return { roomId: null, roomNumber: null };
  const stays = current?.locationId === locationId;
  // Unchanged: keep the link, even if the room was turned off since.
  if (roomId && stays && current.roomId === roomId && !needsRoomNow(current, visit.status)) {
    return { roomId, roomNumber: current.roomNumber };
  }
  if (roomId) {
    const room = await tx.clinicRoom.findFirst({
      where: { organizationId, locationId, id: roomId, isActive: true, deletedAt: null },
      select: { id: true, name: true },
    });
    if (!room) throw new ClinicalInputError("Choose one of this location's active rooms.", "roomId");
    return { roomId: room.id, roomNumber: room.name };
  }
  if (needsRoom(visit.status)) throw new ClinicalInputError(CHOOSE_ROOM, "roomId");
  return { roomId: null, roomNumber: stays && !current.roomId ? current.roomNumber : null };
}

/** The visit is about to enter a room, so the room must still be active. */
const needsRoomNow = (current: Appointment, status: Appointment["status"]) =>
  needsRoom(status) && !needsRoom(current.status);

/** The same rule as the database: the visit type or the location is telehealth. */
export async function isTelehealthVisit(tx: Tx, organizationId: string, visit: Pick<Appointment, "locationId" | "visitType">) {
  if (visit.visitType === "TELEHEALTH") return true;
  return (await tx.clinicLocation.count({ where: { organizationId, id: visit.locationId, type: "TELEHEALTH" } })) > 0;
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
  | "roomId"
  | "roomNumber"
  | "status"
  | "checkedInAt"
  | "cancellationReason"
  | "eligibilityStatus"
  | "eligibilityCheckedAt"
  | "eligibilityCheckedByUserId"
  | "expectedCopayCents"
  | "eligibilityNotes"
  | "eligibilityPayload"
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
  roomId: row.roomId,
  roomNumber: row.roomNumber,
  status: row.status,
  checkedInAt: row.checkedInAt?.toISOString() ?? null,
  cancellationReason: row.cancellationReason,
  eligibilityStatus: row.eligibilityStatus,
  eligibilityCheckedAt: row.eligibilityCheckedAt?.toISOString() ?? null,
  eligibilityCheckedByUserId: row.eligibilityCheckedByUserId,
  expectedCopayCents: row.expectedCopayCents,
  eligibilityNotes: row.eligibilityNotes,
  eligibilityPayload: row.eligibilityPayload as Prisma.InputJsonValue | null,
  encounterId: row.encounterId,
});

/** For a visit that goes back before its coverage was checked. */
export const NO_ELIGIBILITY = {
  eligibilityStatus: null,
  eligibilityCheckedAt: null,
  eligibilityCheckedByUserId: null,
  expectedCopayCents: null,
  eligibilityNotes: null,
  eligibilityPayload: null,
} satisfies Partial<AuditedFields>;

/** Saves only what changed, with its UPDATE entry. Saving no change records nothing. */
export async function applyChange(tx: Tx, session: Session, current: Appointment, data: Partial<AuditedFields>) {
  const { organizationId } = session;
  const { keys, changes } = diff(snapshot(current), snapshot({ ...current, ...data }));
  if (keys.length === 0) return;
  const { eligibilityPayload, ...fields } = data;
  await tx.appointment.update({
    where: { organizationId_id: { organizationId, id: current.id } },
    data: {
      ...fields,
      ...(eligibilityPayload === undefined ? {} : { eligibilityPayload: eligibilityPayload ?? Prisma.DbNull }),
    },
  });
  await audit(tx, session, "UPDATE", RESOURCE, current.id, changes);
}

export async function bookAppointment(session: Session, input: BookingInput) {
  const { organizationId } = session;
  const { patientId, date, time, locationId, durationMinutes, visitType, reasonForVisit } = input;
  if (!DURATIONS.includes(input.durationMinutes)) {
    throw new ClinicalInputError("Choose a duration from the list.", "durationMinutes");
  }
  const { startTime, endTime, timeZone } = await resolveSlot(prisma, organizationId, input);
  const { providerId } = input;
  const fields = { providerId, locationId, durationMinutes, visitType, reasonForVisit };

  return withOverlapCheck(
    () => ({ organizationId, id: null, patientId, providerId, startTime, endTime, timeZone }),
    () =>
      prisma.$transaction(async (tx) => {
        await requireManage(tx, session);
        await requireLocation(tx, session, input.locationId);
        await holdLocation(tx, organizationId, input, startTime);
        await checkHeader(tx, organizationId, input);
        const patient = await tx.patient.findFirst({
          where: { organizationId, id: patientId, isActive: true, deletedAt: null },
          select: { firstName: true, lastName: true },
        });
        if (!patient) throw new ClinicalInputError("Choose an active patient from the search results.", "patientId");

        const isTelehealth = await isTelehealthVisit(tx, organizationId, input);
        const status = isTelehealth ? "PENDING_ELIGIBILITY" : "SCHEDULED";
        const room = await resolveRoom(tx, organizationId, { ...input, status, isTelehealth });
        const row = await tx.appointment.create({
          data: { organizationId, patientId, ...fields, ...room, status, startTime, endTime, createdByUserId: session.userId },
        });
        await audit(tx, session, "CREATE", RESOURCE, row.id, { before: null, after: { patientId, ...snapshot(row) } });
        return {
          savedDate: date,
          notice: `Booked ${personName(patient)} for ${formatLocalTime(time)}.`,
        };
      }),
  );
}

export function checkCurrent(current: Appointment, expectedUpdatedAt: string) {
  if (current.updatedAt.toISOString() !== expectedUpdatedAt) throw new ClinicalInputError(STALE_MESSAGE);
}

export async function rescheduleAppointment(
  session: Session,
  id: string,
  expectedUpdatedAt: string,
  input: RescheduleInput,
) {
  const { organizationId } = session;
  const { providerId, locationId, durationMinutes, visitType, reasonForVisit } = input;
  const fields = { providerId, locationId, durationMinutes, visitType, reasonForVisit };
  const { startTime, endTime, timeZone } = await resolveSlot(prisma, organizationId, input);
  let patientId = "";

  return withOverlapCheck(
    () => ({ organizationId, id, patientId, providerId: input.providerId, startTime, endTime, timeZone }),
    () =>
      prisma.$transaction(async (tx) => {
        await requireManage(tx, session);
        const current = await lockAppointment(tx, session, id);
        patientId = current.patientId;
        checkCurrent(current, expectedUpdatedAt);
        if (editMode(current.status) !== "reschedule") {
          throw new ClinicalInputError("Only appointments that haven't been checked in can be rescheduled.");
        }
        if (!DURATIONS.includes(input.durationMinutes) && input.durationMinutes !== current.durationMinutes) {
          throw new ClinicalInputError("Choose a duration from the list.", "durationMinutes");
        }
        await requireLocation(tx, session, input.locationId);
        await holdLocation(tx, organizationId, input, startTime);
        await checkHeader(tx, organizationId, input, current);
        const wasTelehealth = await isTelehealthVisit(tx, organizationId, current);
        const isTelehealth = await isTelehealthVisit(tx, organizationId, fields);
        let { status } = current;
        if (status === "AWAITING_PAYMENT" && !isTelehealth) {
          throw new ClinicalInputError("Withdraw the payment link before changing this to an in-clinic visit.", "visitType");
        }
        // Each kind of visit starts at its own first step.
        if (TELEHEALTH_PRE_VISIT.includes(status) && !isTelehealth) status = "SCHEDULED";
        else if (isTelehealth && !wasTelehealth) status = "PENDING_ELIGIBILITY";
        // Coverage can change between days. A telehealth visit's check is tied to its payment link.
        const wasOn = localDateTimeIn(await visitTimeZone(tx, current), current.startTime).slice(0, 10);
        const movedDay = !isTelehealth && wasOn !== input.date;
        const room = await resolveRoom(
          tx,
          organizationId,
          { locationId, roomId: input.roomId, status, isTelehealth },
          current,
        );
        await applyChange(tx, session, current, {
          ...fields,
          ...room,
          status,
          startTime,
          endTime,
          ...(isTelehealth !== wasTelehealth || movedDay ? NO_ELIGIBILITY : {}),
        });
        await movePaymentLinks(tx, session, id, startTime);
        return { savedDate: input.date, notice: "Appointment updated." };
      }),
  );
}

/** After check-in only the room and the reason can change. */
export async function updateDetails(session: Session, id: string, expectedUpdatedAt: string, input: DetailsInput) {
  await prisma.$transaction(async (tx) => {
    await requireManage(tx, session);
    const current = await lockAppointment(tx, session, id);
    checkCurrent(current, expectedUpdatedAt);
    if (editMode(current.status) === null) {
      throw new ClinicalInputError("This visit is closed. Undo its status first to change it.");
    }
    const isTelehealth = await isTelehealthVisit(tx, session.organizationId, current);
    const room = await resolveRoom(
      tx,
      session.organizationId,
      { ...current, roomId: input.roomId, isTelehealth },
      current,
    );
    await applyChange(tx, session, current, { reasonForVisit: input.reasonForVisit, ...room });
  });
}

/** Moves a patient who is already in a room to another one. */
export async function changeRoom(session: Session, id: string, expectedUpdatedAt: string, roomId: string | null) {
  await prisma.$transaction(async (tx) => {
    await requireScheduleAccess(tx, session, ({ canRoom }) => canRoom);
    const current = await lockAppointment(tx, session, id);
    checkCurrent(current, expectedUpdatedAt);
    const isTelehealth = await isTelehealthVisit(tx, session.organizationId, current);
    if (!ROOMED.includes(current.status) || isTelehealth) {
      throw new ClinicalInputError("Only a visit that is in a room can be moved to another one.");
    }
    const room = await resolveRoom(tx, session.organizationId, { ...current, roomId, isTelehealth }, current);
    await applyChange(tx, session, current, room);
  });
}

/** The room selector's list: active rooms at the visit's location, and who is in them now. */
export async function getRoomChoices(session: Session, id: string): Promise<RoomChoice[]> {
  const { userId, organizationId } = session;
  const visit = UUID_PATTERN.test(id)
    ? await prisma.appointment.findFirst({ where: { organizationId, id, deletedAt: null }, select: { locationId: true } })
    : null;
  if (!visit) throw new ClinicalInputError(NOT_FOUND);
  if (!canUseLocation(await getLocationAccess(userId, organizationId), visit.locationId)) {
    throw new ClinicalInputError("This appointment is at a location you don't have access to.");
  }
  const rooms = await prisma.clinicRoom.findMany({
    where: { organizationId, locationId: visit.locationId, isActive: true, deletedAt: null },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    select: {
      id: true,
      name: true,
      roomType: true,
      appointments: {
        // Any day: a visit left in a room yesterday still holds it.
        where: { organizationId, deletedAt: null, status: { in: ROOMED }, id: { not: id } },
        orderBy: { startTime: "asc" },
        select: { provider: { select: { firstName: true, lastName: true } } },
      },
    },
  });
  return rooms.map(({ appointments, ...room }) => ({
    ...room,
    occupiedBy: [...new Set(appointments.map(({ provider }) => personName(provider)))],
  }));
}

function statusUpdate(
  current: Appointment,
  change: StatusChange,
  reason: string | null,
  isTelehealth: boolean,
): Partial<AuditedFields> {
  const { status } = current;
  switch (change) {
    case "advance": {
      const step = nextStep(status, isTelehealth);
      if (!step) break;
      return { status: step.to };
    }
    case "with-provider":
      if (canSkipToProvider(status, isTelehealth)) return { status: "WITH_PROVIDER" };
      break;
    case "undo": {
      const to = previousStatus(status, current.checkedInAt !== null, isTelehealth);
      if (!to) break;
      if (status === "CHECKED_IN" && current.encounterId) {
        throw new ClinicalInputError("This check-in can't be undone because a SOAP note is linked to the visit.");
      }
      // A restored visit is cleared again. Undoing one step in clinic keeps the check.
      const restored = status === "CANCELLED" || status === "NO_SHOW";
      const uncleared = to === "PENDING_ELIGIBILITY" || (restored && to === "SCHEDULED");
      return {
        status: to,
        cancellationReason: null,
        ...(status === "CHECKED_IN" ? { checkedInAt: null } : {}),
        ...(uncleared ? NO_ELIGIBILITY : {}),
      };
    }
    case "no-show":
      if (canMarkNoShow(status)) return { status: "NO_SHOW" };
      break;
    case "cancel":
      if (canCancel(status)) return { status: "CANCELLED", cancellationReason: reason };
  }
  throw new ClinicalInputError("That step isn't available for this appointment.");
}

/** Whether any vitals were taken since the patient checked in. */
async function hasIntakeVitals(tx: Tx, { organizationId, patientId, checkedInAt }: Appointment) {
  if (!checkedInAt) return false;
  const where = { organizationId, patientId, deletedAt: null, recordedAt: { gte: intakeStart(checkedInAt) } };
  return (await tx.patientVital.count({ where })) > 0;
}

export async function changeStatus(
  session: Session,
  id: string,
  expectedUpdatedAt: string,
  change: StatusChange,
  reason: string | null,
  roomId: string | null = null,
) {
  const { organizationId } = session;
  const timeZone = await getOrganizationTimezone(organizationId);
  let overlap: Overlap | null = null;
  // Restoring a cancelled or no-show visit can collide with a newer booking.
  await withOverlapCheck(
    () => overlap,
    () =>
      prisma.$transaction(async (tx) => {
        await requireScheduleAccess(tx, session, ({ canRoom }) => canRoom);
        const current = await lockAppointment(tx, session, id);
        const { patientId, providerId, startTime, endTime } = current;
        overlap = { organizationId, id, patientId, providerId, startTime, endTime, timeZone };
        checkCurrent(current, expectedUpdatedAt);
        const isTelehealth = await isTelehealthVisit(tx, organizationId, current);
        const update = statusUpdate(current, change, reason, isTelehealth);
        const status = update.status ?? current.status;
        if (!isRoomingStep(current.status, status)) await requireManage(tx, session);
        if (current.status === "IN_ROOM" && status === "READY_FOR_PROVIDER" && !(await hasIntakeVitals(tx, current))) {
          throw new ClinicalInputError("Record this visit's vitals before marking the patient ready for the doctor.");
        }
        // Entering a room always takes an explicit choice, even if one was planned.
        const entering = current.status === "CHECKED_IN" && status === "IN_ROOM";
        const room =
          needsRoom(status) && !isTelehealth
            ? await resolveRoom(
                tx,
                organizationId,
                { ...current, status, roomId: roomId ?? (entering ? null : current.roomId), isTelehealth },
                current,
              )
            : {};
        await applyChange(tx, session, current, { ...update, ...room });
        // Nobody should pay for a visit that won't happen.
        if (status === "CANCELLED" || status === "NO_SHOW") await withdrawPaymentLinks(tx, session, id);
      }),
  );
}

/**
 * Holds the note's visit for a signature. Always before the note itself is
 * changed, the same order as payments. Signing is not limited by location.
 */
export async function lockNoteVisit(tx: Tx, organizationId: string, encounterId: string): Promise<Appointment | null> {
  await tx.$queryRaw`
    SELECT "id" FROM "Appointment"
    WHERE "organizationId" = ${organizationId}::uuid AND "encounterId" = ${encounterId}::uuid
    FOR UPDATE`;
  return tx.appointment.findFirst({ where: { organizationId, encounterId, deletedAt: null } });
}

/** Signing the note ends the visit. An in-clinic visit that never got a room is left as it is. */
export async function completeSignedVisit(tx: Tx, session: Session, visit: Appointment): Promise<boolean> {
  const isTelehealth = await isTelehealthVisit(tx, session.organizationId, visit);
  const seen = isTelehealth
    ? visit.status === "CHECKED_IN" || ROOMED.includes(visit.status)
    : visit.roomId !== null && ROOMED.includes(visit.status);
  if (seen) await applyChange(tx, session, visit, { status: "COMPLETED" });
  return seen;
}

/**
 * Opens the appointment's note, or starts a draft filled in from the
 * appointment and links it. The draft, the link and both audit entries are
 * saved together. A patient who is ready, or a confirmed telehealth visit, is
 * then with the provider. Returns where to go.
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
    const current = await lockAppointment(tx, session, id);
    const isTelehealth = await isTelehealthVisit(tx, organizationId, current);
    const start: Partial<AuditedFields> =
      current.status === "READY_FOR_PROVIDER" || canStartTelehealth(current.status, isTelehealth)
        ? { status: "WITH_PROVIDER", checkedInAt: current.checkedInAt ?? new Date() }
        : {};
    // A second click, or a colleague, may have started it already.
    if (current.encounterId) {
      const isDraft = await tx.encounter.count({ where: { organizationId, id: current.encounterId, status: "DRAFT" } });
      if (isDraft > 0) await applyChange(tx, session, current, start);
      return current.encounterId;
    }
    if (!canStartNote(current.status, isTelehealth)) {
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
    await applyChange(tx, session, current, { ...start, encounterId: newId });
    return newId;
  });
  return `/patients/${patientId}/encounters/${encounterId}`;
}
