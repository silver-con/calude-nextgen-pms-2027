// Which locations a staff member may use. Every query is limited to the
// session's organization. The schedule enforces this on every read and save.
import "server-only";
import type { Prisma } from "@/app/generated/prisma/client";
import { ForbiddenError, getEffectivePermissions, type Session } from "./auth";
import { audit, ClinicalInputError } from "./clinical";
import { type DbClient, prisma } from "./prisma";
import { MANAGE_USERS } from "./staff";

const UUID_PATTERN = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const RESOURCE = "UserLocationAccess";

export type LocationAccess =
  | { all: true }
  /** `defaultId` is null only when no assigned location is active. */
  | { all: false; ids: string[]; defaultId: string | null };

/** No access at all for an unknown or inactive user, or one from another organization. */
export async function getLocationAccess(
  userId: string,
  organizationId: string,
  db: DbClient = prisma,
): Promise<LocationAccess> {
  const user = await db.user.findFirst({
    where: { id: userId, organizationId, isActive: true, deletedAt: null },
    select: {
      allLocationsAccess: true,
      locationAccess: {
        where: { organizationId, deletedAt: null, location: { deletedAt: null } },
        orderBy: [{ location: { name: "asc" } }, { id: "asc" }],
        select: { locationId: true, isDefault: true, location: { select: { isActive: true } } },
      },
    },
  });
  if (!user) return { all: false, ids: [], defaultId: null };
  if (user.allLocationsAccess) return { all: true };
  const active = user.locationAccess.filter(({ location }) => location.isActive);
  return {
    all: false,
    ids: user.locationAccess.map(({ locationId }) => locationId),
    // If the default was turned off, the first active one stands in.
    defaultId: (active.find(({ isDefault }) => isDefault) ?? active[0])?.locationId ?? null,
  };
}

export const canUseLocation = (access: LocationAccess, locationId: string) =>
  access.all || access.ids.includes(locationId);

/**
 * The location filter to open the schedule with. `requested` is the checked id
 * from the address, "" when there is none; `wantsAll` is an explicit "all".
 */
export function resolveLocationFilter(access: LocationAccess, requested: string, wantsAll: boolean): string {
  if (access.all) return requested;
  if (requested && access.ids.includes(requested)) return requested;
  return wantsAll ? "" : (access.defaultId ?? "");
}

// ─── Staff page ─────────────────────────────────────────────

export type StaffLocation = { id: string; name: string; isActive: boolean; assigned: boolean; isDefault: boolean };
export type StaffLocations = { all: boolean; locations: StaffLocation[] };

/** The Location Access card. Null if the staff member is not in this organization. */
export async function getStaffLocations(session: Session, userId: string): Promise<StaffLocations | null> {
  if (!UUID_PATTERN.test(userId)) return null;
  const { organizationId } = session;
  const [user, locations] = await Promise.all([
    prisma.user.findFirst({
      where: { id: userId, organizationId, deletedAt: null },
      select: {
        allLocationsAccess: true,
        locationAccess: { where: { organizationId, deletedAt: null }, select: { locationId: true, isDefault: true } },
      },
    }),
    prisma.clinicLocation.findMany({
      where: { organizationId, deletedAt: null },
      orderBy: [{ name: "asc" }, { id: "asc" }],
      select: { id: true, name: true, isActive: true },
    }),
  ]);
  if (!user) return null;
  const assigned = new Map(user.locationAccess.map(({ locationId, isDefault }) => [locationId, isDefault]));
  return {
    all: user.allLocationsAccess,
    locations: locations
      .filter(({ id, isActive }) => isActive || assigned.has(id))
      .map((location) => ({
        ...location,
        assigned: assigned.has(location.id),
        isDefault: assigned.get(location.id) ?? false,
      })),
  };
}

export type StaffLocationsInput = { userId: string; all: boolean; locationIds: string[]; defaultId: string | null };

type Tx = Prisma.TransactionClient;

async function loadAssignments(tx: Tx, organizationId: string, userId: string) {
  const user = await tx.user.findFirst({
    where: { id: userId, organizationId, deletedAt: null },
    select: {
      allLocationsAccess: true,
      locationAccess: {
        where: { organizationId, deletedAt: null },
        orderBy: [{ location: { name: "asc" } }, { id: "asc" }],
        select: { locationId: true, isDefault: true, location: { select: { name: true } } },
      },
    },
  });
  if (!user) throw new ClinicalInputError("Staff member not found.");
  return {
    userId,
    allLocationsAccess: user.allLocationsAccess,
    locations: user.locationAccess.map(({ locationId, isDefault, location }) => ({
      locationId,
      name: location.name,
      isDefault,
    })),
  };
}

/**
 * Saves a staff member's locations with one UPDATE entry that shows the whole
 * list before and after. Choosing all locations removes the assignments.
 */
export async function setStaffLocations(session: Session, input: StaffLocationsInput) {
  // Callers pass client input, so check the runtime types too.
  const { userId, all, defaultId } = input;
  if (
    typeof userId !== "string" ||
    !UUID_PATTERN.test(userId) ||
    typeof all !== "boolean" ||
    !Array.isArray(input.locationIds) ||
    !input.locationIds.every((id) => typeof id === "string" && UUID_PATTERN.test(id))
  ) {
    throw new ClinicalInputError("That change is not valid.");
  }
  const { organizationId } = session;
  const selected = all ? [] : [...new Set(input.locationIds)];
  if (!all && selected.length === 0) throw new ClinicalInputError("Choose at least one location.");
  if (!all && (typeof defaultId !== "string" || !selected.includes(defaultId))) {
    throw new ClinicalInputError("Choose which location is the default.");
  }

  await prisma.$transaction(async (tx) => {
    // One admin at a time, so "before" is accurate.
    await tx.$queryRaw`
      SELECT "id" FROM "User"
      WHERE "organizationId" = ${organizationId}::uuid AND "id" = ${userId}::uuid
      FOR NO KEY UPDATE`;
    const permissions = await getEffectivePermissions(session.userId, organizationId, tx);
    if (!permissions.has(MANAGE_USERS)) throw new ForbiddenError(MANAGE_USERS);

    const before = await loadAssignments(tx, organizationId, userId);
    const current = new Set(before.locations.map(({ locationId }) => locationId));
    const locations = await tx.clinicLocation.findMany({
      where: { organizationId, id: { in: selected }, deletedAt: null },
      select: { id: true, name: true, isActive: true },
    });
    const byId = new Map(locations.map((location) => [location.id, location]));
    for (const id of selected) {
      const location = byId.get(id);
      if (!location || (!location.isActive && !current.has(id))) {
        throw new ClinicalInputError("Choose active locations from the list.");
      }
      if (id === defaultId && !location.isActive) {
        throw new ClinicalInputError(`${location.name} is inactive, so it can't be the default.`);
      }
    }

    const mine = { organizationId, userId, deletedAt: null };
    await tx.userLocationAccess.updateMany({
      where: { ...mine, locationId: { notIn: selected } },
      data: { isDefault: false, deletedAt: new Date() },
    });
    // The old default goes first: the database allows only one at a time.
    if (!all) {
      await tx.userLocationAccess.updateMany({
        where: { ...mine, isDefault: true, locationId: { not: defaultId as string } },
        data: { isDefault: false },
      });
    }
    for (const locationId of selected) {
      const isDefault = locationId === defaultId;
      const was = before.locations.find((item) => item.locationId === locationId);
      if (was?.isDefault === isDefault) continue;
      // The unique key includes removed rows, so an old assignment is restored.
      await tx.userLocationAccess.upsert({
        where: { organizationId_userId_locationId: { organizationId, userId, locationId } },
        create: { organizationId, userId, locationId, isDefault },
        update: { isDefault, deletedAt: null },
      });
    }
    if (before.allLocationsAccess !== all) {
      await tx.user.update({
        where: { organizationId_id: { organizationId, id: userId } },
        data: { allLocationsAccess: all },
      });
    }

    const after = await loadAssignments(tx, organizationId, userId);
    if (JSON.stringify(before) === JSON.stringify(after)) return;
    await audit(tx, session, "UPDATE", RESOURCE, userId, { before, after });
  });
}
