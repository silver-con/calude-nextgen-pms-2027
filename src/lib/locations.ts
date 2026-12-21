// Clinic locations, operating hours and provider shifts. Every query is limited
// to the session's organization. Every change re-checks users.manage and is
// saved in one transaction with its AuditLog rows. The database also blocks
// overlapping shifts and shifts outside operating hours; the checks here run
// first so the message can name what is in the way.
import "server-only";
import type { ClinicLocation, Prisma } from "@/app/generated/prisma/client";
import { ForbiddenError, getEffectivePermissions, type Session } from "./auth";
import { audit, diff } from "./clinical";
import { STARTER_ROOMS } from "./clinic-defaults";
import type { ClinicalErrors } from "./clinical-format";
import { errorText } from "./appointments";
import {
  DAYS,
  formatRange,
  type HoursDay,
  type LocationDetail,
  type LocationFields,
  type LocationRow,
} from "./location-format";
import type { NewShiftInput, ShiftInput } from "./location-input";
import { getOrganizationTimezone, listProviders } from "./patients";
import { prisma } from "./prisma";
import { MANAGE_USERS } from "./staff";

const UUID_PATTERN = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const STALE_MESSAGE = "Someone else changed this after the page loaded. Reload the page to see the latest version.";
const SHIFT = "ProviderScheduleRule";
const HOURS = "ClinicLocationHours";

type Tx = Prisma.TransactionClient;

/** A rejected change. The messages are safe to show, keyed by form field. */
export class LocationInputError extends Error {
  readonly name = "LocationInputError";
  readonly errors: ClinicalErrors;
  constructor(errors: ClinicalErrors | string) {
    super("Location change rejected");
    this.errors = typeof errors === "string" ? { form: errors } : errors;
  }
}

const personName = (user: { firstName: string; lastName: string }) => `${user.firstName} ${user.lastName}`;
const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;
const providerName = { select: { firstName: true, lastName: true } };
const activeRule = { isActive: true, deletedAt: null };

const fieldsOf = (row: LocationFields): LocationFields => ({
  name: row.name,
  type: row.type,
  npi: row.npi,
  addressLine1: row.addressLine1,
  addressLine2: row.addressLine2,
  city: row.city,
  state: row.state,
  postalCode: row.postalCode,
  phone: row.phone,
  timezone: row.timezone,
  isActive: row.isActive,
});

// ─── Loading ────────────────────────────────────────────────

/** Every location, active ones first. */
export async function listLocationRows(organizationId: string): Promise<LocationRow[]> {
  const [fallback, rows] = await Promise.all([
    getOrganizationTimezone(organizationId),
    prisma.clinicLocation.findMany({
      where: { organizationId, deletedAt: null },
      orderBy: [{ isActive: "desc" }, { name: "asc" }, { id: "asc" }],
    }),
  ]);
  return rows.map((row) => ({ id: row.id, ...fieldsOf(row), timeZone: row.timezone ?? fallback }));
}

/** One location with its week and shifts. Null if not in this organization. */
export async function getLocationDetail(organizationId: string, id: string): Promise<LocationDetail | null> {
  if (!UUID_PATTERN.test(id)) return null;
  const [fallback, row] = await Promise.all([
    getOrganizationTimezone(organizationId),
    prisma.clinicLocation.findFirst({
      where: { organizationId, id, deletedAt: null },
      include: {
        hours: { where: { organizationId, deletedAt: null } },
        scheduleRules: {
          where: { organizationId, ...activeRule },
          orderBy: [
            { provider: { lastName: "asc" } },
            { provider: { firstName: "asc" } },
            { providerId: "asc" },
            { dayOfWeek: "asc" },
            { startTimeLocal: "asc" },
          ],
          include: { provider: providerName },
        },
      },
    }),
  ]);
  if (!row) return null;
  const byDay = new Map(row.hours.map((day) => [day.dayOfWeek, day]));
  return {
    id: row.id,
    ...fieldsOf(row),
    timeZone: row.timezone ?? fallback,
    updatedAt: row.updatedAt.toISOString(),
    hours: DAYS.map((_, dayOfWeek) => {
      const day = byDay.get(dayOfWeek);
      return {
        dayOfWeek,
        isClosed: day?.isClosed ?? false,
        open: day?.openTimeLocal ?? "",
        close: day?.closeTimeLocal ?? "",
      };
    }),
    hoursVersion: versionOf(row.hours),
    shifts: row.scheduleRules.map((rule) => ({
      id: rule.id,
      providerId: rule.providerId,
      provider: personName(rule.provider),
      dayOfWeek: rule.dayOfWeek,
      start: rule.startTimeLocal,
      end: rule.endTimeLocal,
      updatedAt: rule.updatedAt.toISOString(),
    })),
  };
}

const versionOf = (hours: { dayOfWeek: number; updatedAt: Date }[]) =>
  [...hours]
    .sort((a, b) => a.dayOfWeek - b.dayOfWeek)
    .map(({ dayOfWeek, updatedAt }) => `${dayOfWeek}:${updatedAt.getTime()}`)
    .join();

// ─── Saving ─────────────────────────────────────────────────

/** Runs a save. The database rules are the backstop if a check here missed something. */
async function save<T>(run: (tx: Tx) => Promise<T>): Promise<T> {
  try {
    return await prisma.$transaction(run);
  } catch (error) {
    const text = errorText(error);
    if (/P2034|40P01/.test(text)) {
      throw new LocationInputError("Someone else was saving at the same moment. Please try again.");
    }
    if (text.includes("ProviderScheduleRule_no_overlap")) {
      throw new LocationInputError("This provider already has a shift at that time, here or at another location.");
    }
    if (text.includes("ProviderScheduleRule_within_location_hours")) {
      throw new LocationInputError("That shift is outside this location's operating hours.");
    }
    if (text.includes("ClinicLocationHours_covers_provider_rules")) {
      throw new LocationInputError("A provider is still scheduled outside these hours. Change that shift first.");
    }
    if (text.includes("P2002")) throw new LocationInputError({ name: "Another location already has this name." });
    throw error;
  }
}

/** Reads permissions inside the transaction, so a revoked permission stops the save. */
async function requireManage(tx: Tx, { userId, organizationId }: Session) {
  const permissions = await getEffectivePermissions(userId, organizationId, tx);
  if (!permissions.has(MANAGE_USERS)) throw new ForbiddenError(MANAGE_USERS);
}

/** Locks the location, so hours, shifts and new bookings can't change under a check. */
async function lockLocation(tx: Tx, organizationId: string, id: string): Promise<ClinicLocation> {
  if (UUID_PATTERN.test(id)) {
    await tx.$queryRaw`
      SELECT "id" FROM "ClinicLocation"
      WHERE "organizationId" = ${organizationId}::uuid AND "id" = ${id}::uuid
      FOR UPDATE`;
    const row = await tx.clinicLocation.findFirst({ where: { organizationId, id, deletedAt: null } });
    if (row) return row;
  }
  throw new LocationInputError("Location not found.");
}

async function checkName(tx: Tx, organizationId: string, name: string, id?: string) {
  const taken = await tx.clinicLocation.findFirst({
    where: {
      organizationId,
      name: { equals: name.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" },
      id: id ? { not: id } : undefined,
    },
    select: { id: true },
  });
  if (taken) throw new LocationInputError({ name: "Another location already has this name." });
}

const hoursData = ({ isClosed, open, close }: HoursDay) => ({
  isClosed,
  openTimeLocal: isClosed ? null : open,
  closeTimeLocal: isClosed ? null : close,
});
const hoursSnapshot = (locationId: string, dayOfWeek: number, data: ReturnType<typeof hoursData>) => ({
  locationId,
  dayOfWeek,
  isClosed: data.isClosed,
  openTimeLocal: data.openTimeLocal,
  closeTimeLocal: data.closeTimeLocal,
});

/** A physical location with no rooms gets the starter ones, so its visits can be roomed. */
async function addStarterRooms(tx: Tx, session: Session, locationId: string) {
  const { organizationId } = session;
  if ((await tx.clinicRoom.count({ where: { organizationId, locationId, deletedAt: null } })) > 0) return;
  for (const room of STARTER_ROOMS) {
    const { id } = await tx.clinicRoom.create({ data: { ...room, organizationId, locationId } });
    await audit(tx, session, "CREATE", "ClinicRoom", id, { before: null, after: { locationId, ...room, isActive: true } });
  }
}

/** Creates a location with its week. Returns the new id. */
export async function createLocation(session: Session, fields: LocationFields, hours: HoursDay[]): Promise<string> {
  const { organizationId } = session;
  return save(async (tx) => {
    await requireManage(tx, session);
    await checkName(tx, organizationId, fields.name);
    const row = await tx.clinicLocation.create({ data: { ...fields, organizationId } });
    await audit(tx, session, "CREATE", "ClinicLocation", row.id, { before: null, after: fieldsOf(row) });
    for (const day of hours) {
      const data = hoursData(day);
      const { id } = await tx.clinicLocationHours.create({
        data: { ...data, organizationId, locationId: row.id, dayOfWeek: day.dayOfWeek },
      });
      await audit(tx, session, "CREATE", HOURS, id, { before: null, after: hoursSnapshot(row.id, day.dayOfWeek, data) });
    }
    if (row.type === "PHYSICAL") await addStarterRooms(tx, session, row.id);
    return row.id;
  });
}

/**
 * Turning a location off would strand its visits and shifts, and a new time
 * zone would move them to another hour, so both wait until there are none.
 */
async function checkUnused(tx: Tx, organizationId: string, locationId: string) {
  const [visits, shifts] = await Promise.all([
    tx.appointment.count({
      where: {
        organizationId,
        locationId,
        deletedAt: null,
        status: { notIn: ["CANCELLED", "NO_SHOW", "COMPLETED"] },
        endTime: { gt: new Date() },
      },
    }),
    tx.providerScheduleRule.count({ where: { organizationId, locationId, ...activeRule } }),
  ]);
  return [visits && plural(visits, "upcoming appointment"), shifts && plural(shifts, "provider shift")]
    .filter(Boolean)
    .join(" and ");
}

export async function updateLocation(session: Session, id: string, expectedUpdatedAt: string, fields: LocationFields) {
  const { organizationId } = session;
  const fallback = await getOrganizationTimezone(organizationId);
  await save(async (tx) => {
    await requireManage(tx, session);
    const current = await lockLocation(tx, organizationId, id);
    if (current.updatedAt.toISOString() !== expectedUpdatedAt) throw new LocationInputError(STALE_MESSAGE);
    await checkName(tx, organizationId, fields.name, id);

    const turnedOff = current.isActive && !fields.isActive;
    const moved = (current.timezone ?? fallback) !== (fields.timezone ?? fallback);
    if (turnedOff || moved) {
      const inUse = await checkUnused(tx, organizationId, id);
      const errors: ClinicalErrors = {};
      if (inUse && turnedOff) errors.isActive = `Can't turn this location off: it still has ${inUse}.`;
      if (inUse && moved) errors.timezone = `Can't change the time zone: this location still has ${inUse}.`;
      if (inUse) throw new LocationInputError(errors);
    }

    const { keys, changes } = diff(fieldsOf(current), fields);
    if (keys.length === 0) return;
    await tx.clinicLocation.update({ where: { organizationId_id: { organizationId, id } }, data: fields });
    await audit(tx, session, "UPDATE", "ClinicLocation", id, changes);
    if (keys.includes("type") && fields.type === "PHYSICAL") await addStarterRooms(tx, session, id);
  });
}

/** Saves the whole week or nothing. Each changed day gets its own audit entry. */
export async function saveHours(session: Session, locationId: string, expectedVersion: string, hours: HoursDay[]) {
  const { organizationId } = session;
  await save(async (tx) => {
    await requireManage(tx, session);
    await lockLocation(tx, organizationId, locationId);
    const rows = await tx.clinicLocationHours.findMany({ where: { organizationId, locationId } });
    const live = rows.filter(({ deletedAt }) => !deletedAt);
    if (versionOf(live) !== expectedVersion) throw new LocationInputError(STALE_MESSAGE);

    const rules = await tx.providerScheduleRule.findMany({
      where: { organizationId, locationId, ...activeRule },
      orderBy: [{ startTimeLocal: "asc" }, { id: "asc" }],
      include: { provider: providerName },
    });
    const errors: ClinicalErrors = {};
    for (const { dayOfWeek, isClosed, open, close } of hours) {
      const blocking = rules.filter(
        (rule) =>
          rule.dayOfWeek === dayOfWeek && (isClosed || rule.startTimeLocal < open || rule.endTimeLocal > close),
      );
      if (blocking.length === 0) continue;
      const who = blocking.map(
        (rule) => `${personName(rule.provider)} works ${formatRange(rule.startTimeLocal, rule.endTimeLocal)}`,
      );
      errors[`day-${dayOfWeek}`] =
        `${who.join("; ")} on ${DAYS[dayOfWeek]}s. Change ${blocking.length === 1 ? "that shift" : "those shifts"} first.`;
    }
    if (Object.keys(errors).length > 0) {
      throw new LocationInputError({ form: "No hours were saved. See the highlighted days.", ...errors });
    }

    for (const day of hours) {
      const { dayOfWeek } = day;
      const data = hoursData(day);
      const after = hoursSnapshot(locationId, dayOfWeek, data);
      // The unique key includes removed rows, so a removed day is brought back.
      const row = rows.find((item) => item.dayOfWeek === dayOfWeek);
      const before = row && !row.deletedAt ? hoursSnapshot(locationId, dayOfWeek, row) : null;
      if (JSON.stringify(before) === JSON.stringify(after)) continue;
      const saved = row
        ? await tx.clinicLocationHours.update({
            where: { organizationId_id: { organizationId, id: row.id } },
            data: { ...data, deletedAt: null },
          })
        : await tx.clinicLocationHours.create({ data: { ...data, organizationId, locationId, dayOfWeek } });
      await audit(tx, session, row ? "UPDATE" : "CREATE", HOURS, saved.id, { before, after });
    }
  });
}

// ─── Provider shifts ────────────────────────────────────────

type ShiftSlot = { providerId: string; dayOfWeek: number; start: string; end: string };

/** What stops a shift on one day, in words, or null if it fits. */
async function findShiftProblem(tx: Tx, location: ClinicLocation, slot: ShiftSlot, excludeId?: string) {
  const { organizationId, id: locationId } = location;
  const { providerId, dayOfWeek, start, end } = slot;
  const day = `${DAYS[dayOfWeek]}s`;
  const hours = await tx.clinicLocationHours.findFirst({ where: { organizationId, locationId, dayOfWeek, deletedAt: null } });
  if (hours?.isClosed) return `${location.name} is closed on ${day}.`;
  if (hours?.openTimeLocal && hours.closeTimeLocal && (start < hours.openTimeLocal || end > hours.closeTimeLocal)) {
    return `${location.name} is only open ${formatRange(hours.openTimeLocal, hours.closeTimeLocal)} on ${day}.`;
  }
  const clash = await tx.providerScheduleRule.findFirst({
    where: {
      organizationId,
      providerId,
      dayOfWeek,
      ...activeRule,
      startTimeLocal: { lt: end },
      endTimeLocal: { gt: start },
      id: excludeId ? { not: excludeId } : undefined,
    },
    orderBy: { startTimeLocal: "asc" },
    include: { provider: providerName, location: { select: { name: true } } },
  });
  if (!clash) return null;
  const range = formatRange(clash.startTimeLocal, clash.endTimeLocal);
  return `${personName(clash.provider)} already works at ${clash.location.name} on ${day}, ${range}.`;
}

type RuleFields = {
  providerId: string;
  locationId: string;
  dayOfWeek: number;
  startTimeLocal: string;
  endTimeLocal: string;
  slotDurationMinutes: number;
  deletedAt: Date | null;
};
const ruleSnapshot = (rule: RuleFields) => ({
  providerId: rule.providerId,
  locationId: rule.locationId,
  dayOfWeek: rule.dayOfWeek,
  startTimeLocal: rule.startTimeLocal,
  endTimeLocal: rule.endTimeLocal,
  slotDurationMinutes: rule.slotDurationMinutes,
  deletedAt: rule.deletedAt?.toISOString() ?? null,
});

function checkActive(location: ClinicLocation) {
  if (!location.isActive) throw new LocationInputError("This location is inactive. Turn it on before adding shifts.");
}

/** Adds the same hours on each chosen day, or nothing if any day doesn't fit. */
export async function addShifts(session: Session, locationId: string, input: NewShiftInput) {
  const { organizationId } = session;
  const { providerId, days, start, end } = input;
  const providers = await listProviders(organizationId);
  if (!providers.some(({ id }) => id === providerId)) {
    throw new LocationInputError({ providerId: "Choose a provider from the list." });
  }
  await save(async (tx) => {
    await requireManage(tx, session);
    const location = await lockLocation(tx, organizationId, locationId);
    checkActive(location);
    const problems: string[] = [];
    for (const dayOfWeek of days) {
      const problem = await findShiftProblem(tx, location, { providerId, dayOfWeek, start, end });
      if (problem) problems.push(problem);
    }
    if (problems.length > 0) throw new LocationInputError(problems.join(" "));
    for (const dayOfWeek of days) {
      const row = await tx.providerScheduleRule.create({
        data: { organizationId, providerId, locationId, dayOfWeek, startTimeLocal: start, endTimeLocal: end },
      });
      await audit(tx, session, "CREATE", SHIFT, row.id, { before: null, after: ruleSnapshot(row) });
    }
  });
}

/** Changes a shift's day and times, or removes it (soft delete) when `input` is null. */
export async function updateShift(
  session: Session,
  locationId: string,
  shiftId: string,
  expectedUpdatedAt: string,
  input: ShiftInput | null,
) {
  const { organizationId } = session;
  await save(async (tx) => {
    await requireManage(tx, session);
    const location = await lockLocation(tx, organizationId, locationId);
    const current = UUID_PATTERN.test(shiftId)
      ? await tx.providerScheduleRule.findFirst({ where: { organizationId, locationId, id: shiftId, ...activeRule } })
      : null;
    if (!current || current.updatedAt.toISOString() !== expectedUpdatedAt) throw new LocationInputError(STALE_MESSAGE);

    if (input) {
      checkActive(location);
      const problem = await findShiftProblem(tx, location, { providerId: current.providerId, ...input }, shiftId);
      if (problem) throw new LocationInputError(problem);
    }
    const data = input
      ? { dayOfWeek: input.dayOfWeek, startTimeLocal: input.start, endTimeLocal: input.end }
      : { deletedAt: new Date() };
    const before = ruleSnapshot(current);
    const after = ruleSnapshot({ ...current, ...data });
    if (JSON.stringify(before) === JSON.stringify(after)) return;
    await tx.providerScheduleRule.update({ where: { organizationId_id: { organizationId, id: shiftId } }, data });
    await audit(tx, session, "UPDATE", SHIFT, shiftId, { before, after });
  });
}
