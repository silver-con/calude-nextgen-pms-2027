// The software owner's view across clinics. These are the only app queries that
// are not limited to one organization, so this file must never read patients or
// any other clinical or billing record: only organizations and counts of their
// staff and locations. Every change re-checks the platform admin and is saved
// in one transaction with its AuditLog entries.
import "server-only";
import type { Prisma } from "@/app/generated/prisma/client";
import { errorText } from "./appointments";
import { recordPlatformAuditLog } from "./audit";
import { ForbiddenError, getCurrentSession, type Session, UnauthorizedError } from "./auth";
import { CLINIC_ADMIN_ROLE, FEE_SCHEDULE, PERMISSIONS, ROLES, SEQUENCES, STARTER_ROOMS } from "./clinic-defaults";
import type { ClinicalErrors } from "./clinical-format";
import { DEFAULT_HOURS } from "./location-format";
import type { NewClinicInput } from "./platform-input";
import { prisma } from "./prisma";

const PLATFORM_ADMIN = "platform admin";
export const UUID_PATTERN = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const CLINIC_PAGE_SIZE = 25;

export type Tx = Prisma.TransactionClient;

/** A rejected change. The messages are safe to show, keyed by form field. */
export class PlatformInputError extends Error {
  readonly name = "PlatformInputError";
  readonly errors: ClinicalErrors;
  constructor(errors: ClinicalErrors | string) {
    super("Platform change rejected");
    this.errors = typeof errors === "string" ? { form: errors } : errors;
  }
}

/** The session of a platform admin. Otherwise throws UnauthorizedError or ForbiddenError. */
export async function requirePlatformAdmin(): Promise<Session> {
  const session = await getCurrentSession();
  if (!session) throw new UnauthorizedError();
  if (!session.isPlatformAdmin) throw new ForbiddenError(PLATFORM_ADMIN);
  return session;
}

/** The session if it belongs to a platform admin, otherwise null. */
export async function getPlatformAdminSession(): Promise<Session | null> {
  const session = await getCurrentSession();
  return session?.isPlatformAdmin ? session : null;
}

/** Reads the flag inside the transaction, so a removed admin cannot finish a save. */
async function checkPlatformAdmin(tx: Tx, { userId, organizationId }: Session) {
  const found = await tx.user.count({
    where: { id: userId, organizationId, isPlatformAdmin: true, isActive: true, deletedAt: null },
  });
  if (found === 0) throw new ForbiddenError(PLATFORM_ADMIN);
}

// ─── Dashboard ──────────────────────────────────────────────

const clinics = { isPlatform: false, deletedAt: null } satisfies Prisma.OrganizationWhereInput;
const live = { isActive: true, deletedAt: null };

export type PlatformQuery = { q: string; page: number; created: string | null };

/** Reads the search, page and just-created clinic from the URL. Unrecognized values are ignored. */
export function parsePlatformQuery({ q, page, created }: Record<string, string | string[] | undefined>): PlatformQuery {
  return {
    q: typeof q === "string" ? q.trim().slice(0, 200) : "",
    page: typeof page === "string" && /^[1-9]\d{0,8}$/.test(page) ? Number(page) : 1,
    created: typeof created === "string" && UUID_PATTERN.test(created) ? created : null,
  };
}

function searchFilter(q: string): Prisma.OrganizationWhereInput {
  if (!q) return {};
  const matches: Prisma.OrganizationWhereInput[] = [
    { name: { contains: q, mode: "insensitive" } },
    { taxId: { contains: q } },
  ];
  // An NPI, or a Tax ID typed without its dash.
  const digits = /^[\d\s-]+$/.test(q) ? q.replace(/\D/g, "") : "";
  if (digits) matches.push({ npi: { contains: digits } });
  if (digits.length > 2) matches.push({ taxId: { startsWith: `${digits.slice(0, 2)}-${digits.slice(2)}` } });
  return { OR: matches };
}

/** Totals over every clinic, and one page of the clinics that match the search. */
export async function loadPlatform({ q, page: requestedPage, created }: PlatformQuery) {
  const session = await requirePlatformAdmin();
  const where = { ...clinics, ...searchFilter(q) };
  const [total, active, staff, locations, matching, platform, createdClinic] = await Promise.all([
    prisma.organization.count({ where: clinics }),
    prisma.organization.count({ where: { ...clinics, isActive: true } }),
    prisma.user.count({ where: { ...live, organization: clinics } }),
    prisma.clinicLocation.count({ where: { ...live, organization: clinics } }),
    prisma.organization.count({ where }),
    prisma.organization.findUniqueOrThrow({ where: { id: session.organizationId }, select: { timezone: true } }),
    created ? prisma.organization.findFirst({ where: { ...clinics, id: created }, select: { id: true, name: true } }) : null,
  ]);

  const pageCount = Math.max(1, Math.ceil(matching / CLINIC_PAGE_SIZE));
  const page = Math.min(requestedPage, pageCount);
  const rows = await prisma.organization.findMany({
    where,
    orderBy: [{ name: "asc" }, { id: "asc" }],
    skip: (page - 1) * CLINIC_PAGE_SIZE,
    take: CLINIC_PAGE_SIZE,
    select: {
      id: true,
      name: true,
      npi: true,
      taxId: true,
      timezone: true,
      isActive: true,
      createdAt: true,
      _count: { select: { users: { where: live }, locations: { where: live } } },
    },
  });
  return {
    totals: { total, active, suspended: total - active, staff, locations },
    clinics: rows.map(({ _count, ...row }) => ({ ...row, staff: _count.users, locations: _count.locations })),
    matching,
    page,
    pageCount,
    timezone: platform.timezone,
    created: createdClinic,
  };
}

// ─── Suspend and activate ───────────────────────────────────

/** Suspending blocks the clinic's staff from their next request. No data changes. */
export async function setClinicActive(session: Session, clinicId: string, isActive: boolean) {
  // Callers pass client input, so check the runtime types too.
  if (typeof clinicId !== "string" || !UUID_PATTERN.test(clinicId) || typeof isActive !== "boolean") {
    throw new PlatformInputError("That change is not valid.");
  }
  await prisma.$transaction(async (tx) => {
    await checkPlatformAdmin(tx, session);
    // Locked, so two changes at once run one by one and "before" stays accurate.
    await tx.$queryRaw`SELECT "id" FROM "Organization" WHERE "id" = ${clinicId}::uuid FOR NO KEY UPDATE`;
    const clinic = await tx.organization.findFirst({
      where: { ...clinics, id: clinicId },
      select: { name: true, isActive: true },
    });
    if (!clinic) throw new PlatformInputError("Clinic not found.");
    if (clinic.isActive === isActive) return; // Already in this state.

    await tx.organization.update({ where: { id: clinicId }, data: { isActive } });
    await recordPlatformAuditLog(
      {
        action: "UPDATE",
        resourceType: "Organization",
        resourceId: clinicId,
        changes: { before: { name: clinic.name, isActive: clinic.isActive }, after: { name: clinic.name, isActive } },
      },
      { db: tx, session, clinicId },
    );
  });
}

// ─── Onboarding ─────────────────────────────────────────────

const NPI_TAKEN = "Another organization already uses this NPI.";
const EMAIL_TAKEN = "Another user already has this email.";

/** Creates a clinic that is ready to use, all or nothing. Returns its id. */
export async function createClinic(session: Session, { clinic, location, admin }: NewClinicInput): Promise<string> {
  try {
    return await prisma.$transaction(async (tx) => {
      await checkPlatformAdmin(tx, session);
      // Checked first so both problems can be shown at once. The unique indexes have the final say.
      const errors: ClinicalErrors = {};
      if (await tx.organization.count({ where: { npi: clinic.npi } })) errors.npi = NPI_TAKEN;
      if (await tx.user.count({ where: { email: admin.email } })) errors.email = EMAIL_TAKEN;
      if (Object.keys(errors).length > 0) throw new PlatformInputError(errors);

      const { id: organizationId } = await tx.organization.create({ data: clinic, select: { id: true } });

      const { id: locationId } = await tx.clinicLocation.create({
        data: { ...location, organizationId },
        select: { id: true },
      });
      await tx.clinicLocationHours.createMany({
        data: DEFAULT_HOURS.map(({ dayOfWeek, isClosed, open, close }) => ({
          organizationId,
          locationId,
          dayOfWeek,
          isClosed,
          openTimeLocal: isClosed ? null : open,
          closeTimeLocal: isClosed ? null : close,
        })),
      });

      // The first location is always a physical one.
      await tx.clinicRoom.createMany({ data: STARTER_ROOMS.map((room) => ({ ...room, organizationId, locationId })) });

      const permissions = await tx.permission.createManyAndReturn({
        data: PERMISSIONS.map((permission) => ({ ...permission, organizationId })),
        select: { id: true, key: true },
      });
      const roles = await tx.role.createManyAndReturn({
        data: ROLES.map(({ name, description }) => ({ organizationId, name, description, isSystem: true })),
        select: { id: true, name: true },
      });
      const permissionIds = new Map(permissions.map(({ id, key }) => [key, id]));
      const roleIds = new Map(roles.map(({ id, name }) => [name, id]));
      const idOf = (ids: Map<string, string>, key: string) => {
        const id = ids.get(key);
        if (!id) throw new Error(`Clinic defaults are missing "${key}".`);
        return id;
      };
      await tx.rolePermission.createMany({
        data: ROLES.flatMap((role) =>
          role.permissions.map((key) => ({
            organizationId,
            roleId: idOf(roleIds, role.name),
            permissionId: idOf(permissionIds, key),
          })),
        ),
      });

      const { id: adminId } = await tx.user.create({
        data: { ...admin, organizationId, roleId: idOf(roleIds, CLINIC_ADMIN_ROLE) },
        select: { id: true },
      });
      await tx.organizationSequence.createMany({ data: SEQUENCES.map((sequence) => ({ ...sequence, organizationId })) });
      await tx.feeScheduleItem.createMany({ data: FEE_SCHEDULE.map((fee) => ({ ...fee, organizationId })) });

      await recordPlatformAuditLog(
        {
          action: "CREATE",
          resourceType: "Organization",
          resourceId: organizationId,
          changes: {
            before: null,
            after: {
              ...clinic,
              isActive: true,
              firstLocation: { id: locationId, ...location, hours: "Monday to Friday 08:00-18:00", rooms: STARTER_ROOMS.map(({ name }) => name) },
              clinicAdmin: { id: adminId, ...admin },
              permissions: PERMISSIONS.map(({ key }) => key),
              roles: ROLES.map(({ name }) => name),
              sequences: SEQUENCES,
              feeSchedule: FEE_SCHEDULE.map(({ cptCode, standardFeeCents }) => ({ cptCode, standardFeeCents })),
            },
          },
        },
        { db: tx, session, clinicId: organizationId },
      );
      return organizationId;
    });
  } catch (error) {
    // Someone took the NPI or email between the check and the save.
    const text = errorText(error);
    if (text.includes("P2002")) {
      if (/npi/i.test(text)) throw new PlatformInputError({ npi: NPI_TAKEN });
      if (/email/i.test(text)) throw new PlatformInputError({ email: EMAIL_TAKEN });
    }
    throw error;
  }
}
