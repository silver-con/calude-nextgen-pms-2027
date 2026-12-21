// A location's exam and procedure rooms. Every query is limited to the
// session's organization. Room setup needs users.manage, checked again inside
// each transaction and saved with its AuditLog row. The database also refuses to
// turn off a room a visit is in.
import "server-only";
import type { Prisma } from "@/app/generated/prisma/client";
import type { RoomType } from "@/app/generated/prisma/enums";
import { addDays, CLOSED_STATUSES, ROOMED } from "./appointment-format";
import { errorText } from "./appointments";
import { ForbiddenError, getEffectivePermissions, type Session } from "./auth";
import { audit } from "./clinical";
import { zonedTimeToUtc } from "./clinical-input";
import type { RoomItem } from "./location-format";
import { LocationInputError } from "./locations";
import { todayIn } from "./patient-format";
import { getOrganizationTimezone } from "./patients";
import { prisma } from "./prisma";
import { MANAGE_USERS } from "./staff";

const RESOURCE = "ClinicRoom";
const UUID_PATTERN = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

type Tx = Prisma.TransactionClient;

/** Every room at a location, active ones first. */
export async function listRooms(organizationId: string, locationId: string): Promise<RoomItem[]> {
  const rooms = await prisma.clinicRoom.findMany({
    where: { organizationId, locationId, deletedAt: null },
    orderBy: [{ isActive: "desc" }, { name: "asc" }, { id: "asc" }],
    select: { id: true, name: true, roomType: true, isActive: true, updatedAt: true },
  });
  return rooms.map((room) => ({ ...room, updatedAt: room.updatedAt.toISOString() }));
}

async function save<T>(session: Session, run: (tx: Tx) => Promise<T>): Promise<T> {
  try {
    return await prisma.$transaction(async (tx) => {
      const permissions = await getEffectivePermissions(session.userId, session.organizationId, tx);
      if (!permissions.has(MANAGE_USERS)) throw new ForbiddenError(MANAGE_USERS);
      return run(tx);
    });
  } catch (error) {
    const text = errorText(error);
    if (/P2034|40P01/.test(text)) {
      throw new LocationInputError("Someone else was saving at the same moment. Please try again.");
    }
    if (text.includes("P2002")) throw new LocationInputError({ name: "This location already has a room with this name." });
    if (text.includes("is in use by a visit")) {
      throw new LocationInputError("Can't deactivate this room: a patient is in it right now.");
    }
    throw error;
  }
}

export async function addRoom(session: Session, locationId: string, input: { name: string; roomType: RoomType }) {
  const { organizationId } = session;
  if (!UUID_PATTERN.test(locationId)) throw new LocationInputError("Location not found.");
  await save(session, async (tx) => {
    // The lock stops the location being turned off or made telehealth meanwhile.
    await tx.$queryRaw`
      SELECT "id" FROM "ClinicLocation"
      WHERE "organizationId" = ${organizationId}::uuid AND "id" = ${locationId}::uuid
      FOR SHARE`;
    const location = await tx.clinicLocation.findFirst({ where: { organizationId, id: locationId, deletedAt: null } });
    if (!location) throw new LocationInputError("Location not found.");
    if (location.type !== "PHYSICAL") throw new LocationInputError("Telehealth locations don't have rooms.");
    if (!location.isActive) throw new LocationInputError("This location is inactive. Turn it on before adding rooms.");
    const { id } = await tx.clinicRoom.create({ data: { ...input, organizationId, locationId } });
    await audit(tx, session, "CREATE", RESOURCE, id, { before: null, after: { locationId, ...input, isActive: true } });
  });
}

export async function setRoomActive(
  session: Session,
  locationId: string,
  roomId: string,
  expectedUpdatedAt: string,
  isActive: boolean,
) {
  const { organizationId } = session;
  if (![locationId, roomId].every((id) => UUID_PATTERN.test(id))) throw new LocationInputError("Room not found.");
  const fallback = await getOrganizationTimezone(organizationId);
  await save(session, async (tx) => {
    // Giving a visit a room takes a shared lock on it, so none can slip in here.
    await tx.$queryRaw`
      SELECT "id" FROM "ClinicRoom"
      WHERE "organizationId" = ${organizationId}::uuid AND "id" = ${roomId}::uuid
      FOR UPDATE`;
    const room = await tx.clinicRoom.findFirst({
      where: { organizationId, locationId, id: roomId, deletedAt: null },
      include: { location: { select: { timezone: true } } },
    });
    if (!room) throw new LocationInputError("Room not found.");
    if (room.updatedAt.toISOString() !== expectedUpdatedAt) {
      throw new LocationInputError("Someone else changed this room. Reload the page to see the latest version.");
    }
    if (room.isActive === isActive) return;

    if (!isActive) {
      const timeZone = room.location.timezone ?? fallback;
      const today = todayIn(timeZone);
      // The day's first minute can be skipped by a clock change; noon the day before is a safe stand-in.
      const startOfDay =
        zonedTimeToUtc(`${today}T00:00`, timeZone) ?? new Date(`${addDays(today, -1)}T12:00:00Z`);
      const visits = await tx.appointment.count({
        where: {
          organizationId,
          roomId,
          deletedAt: null,
          OR: [{ status: { in: ROOMED } }, { status: { notIn: CLOSED_STATUSES }, startTime: { gte: startOfDay } }],
        },
      });
      if (visits > 0) {
        throw new LocationInputError(
          `Can't deactivate ${room.name}: ${visits} active ${visits === 1 ? "visit is" : "visits are"} assigned to it. Move ${visits === 1 ? "it" : "them"} to another room first.`,
        );
      }
    }
    await tx.clinicRoom.update({ where: { organizationId_id: { organizationId, id: roomId } }, data: { isActive } });
    await audit(tx, session, "UPDATE", RESOURCE, roomId, {
      before: { isActive: room.isActive },
      after: { isActive },
    });
  });
}
