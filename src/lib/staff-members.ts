// Adding staff and changing their name, base role and status. Every query is
// limited to the session's organization, except the check that an email is
// unused. Every change re-checks users.manage and is saved in one transaction
// with its AuditLog rows.
import "server-only";
import type { OverrideEffect, Prisma } from "@/app/generated/prisma/client";
import { errorText } from "./appointments";
import { recordAuditLog } from "./audit";
import { ForbiddenError, getEffectivePermissions, type Session } from "./auth";
import { CLINIC_ADMIN_ROLE } from "./clinic-defaults";
import { audit, diff } from "./clinical";
import type { ClinicalErrors } from "./clinical-format";
import { prisma } from "./prisma";
import { MANAGE_USERS } from "./staff";
import type { NewStaffInput, StaffDetailsInput } from "./staff-input";

const UUID_PATTERN = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const PRESCRIBE = "rx.prescribe";
const STALE_MESSAGE = "Someone else changed this person after the page loaded. Reload the page to see the latest version.";
// Never says which clinic: that would reveal another clinic's staff.
const EMAIL_TAKEN = "This email is already in use.";

type Tx = Prisma.TransactionClient;

/** A rejected change. The messages are safe to show, keyed by form field. */
export class StaffInputError extends Error {
  readonly name = "StaffInputError";
  readonly errors: ClinicalErrors;
  constructor(errors: ClinicalErrors | string) {
    super("Staff change rejected");
    this.errors = typeof errors === "string" ? { form: errors } : errors;
  }
}

// ─── Loading ────────────────────────────────────────────────

const listRoles = (organizationId: string) =>
  prisma.role.findMany({
    where: { organizationId, deletedAt: null },
    orderBy: { id: "asc" },
    select: { id: true, name: true },
  });

/** The roles and active locations offered when adding someone. */
export async function getNewStaffOptions({ organizationId }: Session) {
  const [roles, locations] = await Promise.all([
    listRoles(organizationId),
    prisma.clinicLocation.findMany({
      where: { organizationId, isActive: true, deletedAt: null },
      orderBy: [{ name: "asc" }, { id: "asc" }],
      select: { id: true, name: true, isActive: true },
    }),
  ]);
  return { roles, locations };
}

/** Someone who was just added, for the success message. Null if not in this organization. */
export async function getStaffName(organizationId: string, userId: unknown) {
  if (typeof userId !== "string" || !UUID_PATTERN.test(userId)) return null;
  const user = await prisma.user.findFirst({
    where: { id: userId, organizationId, deletedAt: null },
    select: { firstName: true, lastName: true, role: { select: { name: true } } },
  });
  return user && { name: `${user.firstName} ${user.lastName}`, roleName: user.role.name };
}

export type StaffDetails = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  roleId: string;
  roleName: string;
  isActive: boolean;
  /** Your own account: the role and status cannot be changed. */
  isSelf: boolean;
  updatedAt: string;
  roles: { id: string; name: string }[];
};

/** The Staff Details card. Null if the staff member is not in this organization. */
export async function getStaffDetails(session: Session, userId: string): Promise<StaffDetails | null> {
  if (!UUID_PATTERN.test(userId)) return null;
  const { organizationId } = session;
  const [user, roles] = await Promise.all([
    prisma.user.findFirst({
      where: { id: userId, organizationId, deletedAt: null },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        roleId: true,
        isActive: true,
        updatedAt: true,
        role: { select: { name: true } },
      },
    }),
    listRoles(organizationId),
  ]);
  if (!user) return null;
  const { role, updatedAt, ...details } = user;
  return {
    ...details,
    roleName: role.name,
    isSelf: user.id === session.userId,
    updatedAt: updatedAt.toISOString(),
    roles,
  };
}

// ─── Saving ─────────────────────────────────────────────────

/** Reads permissions inside the transaction, so a revoked permission stops the save. */
async function requireManage(tx: Tx, { userId, organizationId }: Session) {
  const permissions = await getEffectivePermissions(userId, organizationId, tx);
  if (!permissions.has(MANAGE_USERS)) throw new ForbiddenError(MANAGE_USERS);
}

async function findRole(tx: Tx, organizationId: string, id: string) {
  const role = await tx.role.findFirst({
    where: { id, organizationId, deletedAt: null },
    select: {
      id: true,
      name: true,
      permissions: { where: { organizationId }, select: { permissionId: true, permission: { select: { key: true } } } },
    },
  });
  if (!role) throw new StaffInputError({ roleId: "Choose a base role from the list." });
  return role;
}

/** Adds an active staff member with their role and locations. Returns the new id. */
export async function createStaff(session: Session, { locations: choice, ...input }: NewStaffInput): Promise<string> {
  const { organizationId } = session;
  try {
    return await prisma.$transaction(async (tx) => {
      await requireManage(tx, session);
      const role = await findRole(tx, organizationId, input.roleId);
      const locations = choice.all
        ? []
        : await tx.clinicLocation.findMany({
            where: { organizationId, id: { in: choice.assigned }, isActive: true, deletedAt: null },
            orderBy: [{ name: "asc" }, { id: "asc" }],
            select: { id: true, name: true },
          });
      if (!choice.all && locations.length !== choice.assigned.length) {
        throw new StaffInputError({ locations: "Choose active locations from the list." });
      }
      // Unique on the whole platform, also against removed users. The unique index has the final say.
      if (await tx.user.count({ where: { email: input.email } })) throw new StaffInputError({ email: EMAIL_TAKEN });

      const user = await tx.user.create({
        data: { ...input, organizationId, isActive: true, allLocationsAccess: choice.all },
        select: { id: true },
      });
      const assigned = locations.map(({ id, name }) => ({ locationId: id, name, isDefault: id === choice.defaultId }));
      await tx.userLocationAccess.createMany({
        data: assigned.map(({ locationId, isDefault }) => ({ organizationId, userId: user.id, locationId, isDefault })),
      });
      await audit(tx, session, "CREATE", "User", user.id, {
        before: null,
        after: { ...input, role: role.name, isActive: true, allLocationsAccess: choice.all, locations: assigned },
      });
      return user.id;
    });
  } catch (error) {
    // Someone took the email between the check and the save.
    const text = errorText(error);
    if (text.includes("P2002") && /email/i.test(text)) throw new StaffInputError({ email: EMAIL_TAKEN });
    throw error;
  }
}

/** What an admin must agree to before a role change or deactivation is saved. */
export type StaffChangeImpact = {
  deactivates: boolean;
  /** Set when the base role changes. */
  newRole: string | null;
  upcomingVisits: number;
  activeShifts: number;
  /** They can be booked now but could not be afterwards. */
  losesProvider: boolean;
  overridesKept: number;
  overridesRemoved: number;
};
export type StaffSaveResult = { saved: true } | { saved: false; impact: StaffChangeImpact };

/**
 * Saves the name, base role and status. A change that affects more than this
 * card returns its impact and saves nothing, until it is called again with that
 * same impact as `confirmed`. If the numbers changed meanwhile, it asks again.
 */
export async function updateStaff(
  session: Session,
  userId: string,
  expectedUpdatedAt: string,
  input: StaffDetailsInput,
  confirmed: string | null,
): Promise<StaffSaveResult> {
  if (typeof userId !== "string" || !UUID_PATTERN.test(userId)) throw new StaffInputError("Staff member not found.");
  const { organizationId } = session;

  return prisma.$transaction(async (tx) => {
    // Locks all of the clinic's staff, in a fixed order. Role and status changes
    // then run one by one, so two admins cannot remove each other at once and
    // leave the clinic without a Clinic Admin.
    await tx.$queryRaw`
      SELECT "id" FROM "User"
      WHERE "organizationId" = ${organizationId}::uuid
      ORDER BY "id"
      FOR NO KEY UPDATE`;
    await requireManage(tx, session);

    const user = await tx.user.findFirst({
      where: { id: userId, organizationId, deletedAt: null },
      select: {
        firstName: true,
        lastName: true,
        roleId: true,
        isActive: true,
        updatedAt: true,
        role: { select: { name: true } },
        permissionOverrides: {
          where: { organizationId },
          select: {
            id: true,
            permissionId: true,
            effect: true,
            reason: true,
            permission: { select: { key: true } },
          },
        },
      },
    });
    if (!user) throw new StaffInputError("Staff member not found.");
    if (user.updatedAt.toISOString() !== expectedUpdatedAt) throw new StaffInputError(STALE_MESSAGE);

    const roleChanges = input.roleId !== user.roleId;
    const deactivates = user.isActive && !input.isActive;
    if (userId === session.userId && (roleChanges || input.isActive !== user.isActive)) {
      throw new StaffInputError("You can't change your own base role or status. Ask another admin to do it.");
    }
    const newRole = roleChanges ? await findRole(tx, organizationId, input.roleId) : null;

    if (user.isActive && user.role.name === CLINIC_ADMIN_ROLE && (deactivates || newRole)) {
      const others = await tx.user.count({
        where: {
          organizationId,
          id: { not: userId },
          isActive: true,
          deletedAt: null,
          role: { name: CLINIC_ADMIN_ROLE, deletedAt: null },
          permissionOverrides: { none: { organizationId, effect: "REVOKE", permission: { key: MANAGE_USERS } } },
        },
      });
      if (others === 0) {
        throw new StaffInputError({
          [deactivates ? "status" : "roleId"]:
            "This is the clinic's last active Clinic Admin. Add or activate another one first.",
        });
      }
    }

    // An override that the new role already covers says nothing any more.
    const inNewRole = new Set(newRole?.permissions.map(({ permissionId }) => permissionId));
    const redundant = newRole
      ? user.permissionOverrides.filter((o) => (o.effect === "GRANT") === inNewRole.has(o.permissionId))
      : [];

    if (deactivates || newRole) {
      const [upcomingVisits, activeShifts, current] = await Promise.all([
        tx.appointment.count({
          where: {
            organizationId,
            providerId: userId,
            deletedAt: null,
            status: { notIn: ["CANCELLED", "NO_SHOW", "COMPLETED"] },
            endTime: { gt: new Date() },
          },
        }),
        tx.providerScheduleRule.count({
          where: { organizationId, providerId: userId, isActive: true, deletedAt: null },
        }),
        getEffectivePermissions(userId, organizationId, tx),
      ]);
      const prescribe = user.permissionOverrides.find(({ permission }) => permission.key === PRESCRIBE);
      const prescribesAfter =
        input.isActive &&
        (prescribe
          ? prescribe.effect === "GRANT"
          : newRole
            ? newRole.permissions.some(({ permission }) => permission.key === PRESCRIBE)
            : current.has(PRESCRIBE));
      const impact: StaffChangeImpact = {
        deactivates,
        newRole: newRole?.name ?? null,
        upcomingVisits,
        activeShifts,
        losesProvider: current.has(PRESCRIBE) && !prescribesAfter,
        overridesKept: newRole ? user.permissionOverrides.length - redundant.length : 0,
        overridesRemoved: redundant.length,
      };
      const matters = deactivates || upcomingVisits + activeShifts + user.permissionOverrides.length > 0;
      if (matters && confirmed !== JSON.stringify(impact)) return { saved: false, impact };
    }

    const { keys, changes } = diff(
      {
        firstName: user.firstName,
        lastName: user.lastName,
        roleId: user.roleId,
        role: user.role.name,
        isActive: user.isActive,
      },
      { ...input, role: newRole?.name ?? user.role.name },
    );
    if (keys.length === 0) return { saved: true };

    await tx.user.update({ where: { organizationId_id: { organizationId, id: userId } }, data: input });
    await audit(tx, session, "UPDATE", "User", userId, changes);

    for (const { id, permissionId, permission, effect, reason } of redundant) {
      await tx.userPermissionOverride.delete({
        where: { organizationId_userId_permissionId: { organizationId, userId, permissionId } },
      });
      // Access stays the same; it now comes from the role.
      const allowed = effect === "GRANT";
      const snapshot = (value: OverrideEffect | null, inheritedFromRole: boolean) => ({
        userId,
        permission: permission.key,
        effect: value,
        inheritedFromRole,
        allowed,
        reason: value && reason,
      });
      const before = await tx.rolePermission.count({ where: { organizationId, roleId: user.roleId, permissionId } });
      await recordAuditLog(
        {
          action: "PERMISSION_CHANGE",
          resourceType: "UserPermissionOverride",
          resourceId: id,
          changes: { before: snapshot(effect, before > 0), after: snapshot(null, allowed) },
        },
        { db: tx, session },
      );
    }
    return { saved: true };
  });
}
