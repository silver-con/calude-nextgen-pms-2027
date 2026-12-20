import "server-only";
import type { OverrideEffect } from "@/app/generated/prisma/client";
import { recordAuditLog } from "./audit";
import {
  ForbiddenError,
  getEffectivePermissions,
  requirePermission,
  type Session,
  UnauthorizedError,
} from "./auth";
import { prisma } from "./prisma";

export const MANAGE_USERS = "users.manage";

const CATEGORY_ORDER = ["Patients", "Scheduling", "Clinical", "Billing", "Admin"];
const UUID_PATTERN = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** A rejected change whose message is safe to show to the user. */
export class StaffPermissionError extends Error {
  readonly name = "StaffPermissionError";
}

export type StaffPermission = {
  id: string;
  key: string;
  label: string;
  /** Whether the base role includes this permission. */
  inherited: boolean;
  /** Null when the user simply inherits from the base role. */
  effect: OverrideEffect | null;
  /** True when this box cannot be changed: your own users.manage. */
  locked: boolean;
};

/** The current session if it may manage staff, otherwise null. */
export async function getStaffAdminSession(): Promise<Session | null> {
  try {
    return (await requirePermission(MANAGE_USERS)).session;
  } catch (error) {
    if (error instanceof ForbiddenError || error instanceof UnauthorizedError) return null;
    throw error;
  }
}

export function listStaff(organizationId: string) {
  return prisma.user.findMany({
    where: { organizationId, deletedAt: null },
    orderBy: { id: "asc" },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      isActive: true,
      role: { select: { name: true } },
      _count: { select: { permissionOverrides: { where: { organizationId } } } },
    },
  });
}

/** One staff member and every permission, grouped by category. Null if not in this organization. */
export async function getStaffPermissions(session: Session, userId: string) {
  if (!UUID_PATTERN.test(userId)) return null;
  const { organizationId } = session;

  const [user, permissions] = await Promise.all([
    prisma.user.findFirst({
      where: { id: userId, organizationId, deletedAt: null },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        role: {
          select: {
            name: true,
            deletedAt: true,
            permissions: { where: { organizationId }, select: { permissionId: true } },
          },
        },
        permissionOverrides: {
          where: { organizationId },
          select: { permissionId: true, effect: true },
        },
      },
    }),
    prisma.permission.findMany({
      where: { organizationId },
      orderBy: { id: "asc" },
      select: { id: true, key: true, description: true, category: true },
    }),
  ]);
  if (!user) return null;

  const inheritedIds = new Set(user.role.deletedAt ? [] : user.role.permissions.map((p) => p.permissionId));
  const effects = new Map(user.permissionOverrides.map((o) => [o.permissionId, o.effect]));

  const groups = new Map<string, StaffPermission[]>(CATEGORY_ORDER.map((category) => [category, []]));
  for (const { id, key, description, category } of permissions) {
    const group = groups.get(category) ?? [];
    group.push({
      id,
      key,
      label: description ?? key,
      inherited: inheritedIds.has(id),
      effect: effects.get(id) ?? null,
      locked: user.id === session.userId && key === MANAGE_USERS,
    });
    groups.set(category, group);
  }

  return {
    id: user.id,
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email,
    roleName: user.role.name,
    overrideCount: user.permissionOverrides.length,
    categories: [...groups]
      .filter(([, items]) => items.length > 0)
      .map(([name, items]) => ({ name, permissions: items })),
  };
}

/**
 * Sets whether a staff member has a permission. Stores a GRANT or REVOKE when
 * that differs from the base role, and removes the override when it matches.
 * The change and its audit entry are saved together or not at all.
 */
export async function setStaffPermission(
  session: Session,
  { userId, permissionId, allowed }: { userId: string; permissionId: string; allowed: boolean },
) {
  // Callers pass client input, so check the runtime types too.
  if (
    typeof userId !== "string" ||
    typeof permissionId !== "string" ||
    typeof allowed !== "boolean" ||
    !UUID_PATTERN.test(userId) ||
    !UUID_PATTERN.test(permissionId)
  ) {
    throw new StaffPermissionError("That change is not valid.");
  }
  const { organizationId } = session;

  await prisma.$transaction(async (tx) => {
    // Lock both users, in a fixed order, before checking anything. Concurrent
    // edits then run one by one: "before" values stay accurate, and two admins
    // cannot remove each other's access at the same moment.
    await tx.$queryRaw`
      SELECT "id" FROM "User"
      WHERE "organizationId" = ${organizationId}::uuid
        AND "id" IN (${session.userId}::uuid, ${userId}::uuid)
      ORDER BY "id"
      FOR NO KEY UPDATE`;

    const actorPermissions = await getEffectivePermissions(session.userId, organizationId, tx);
    if (!actorPermissions.has(MANAGE_USERS)) throw new ForbiddenError(MANAGE_USERS);

    const user = await tx.user.findFirst({
      where: { id: userId, organizationId, deletedAt: null },
      select: { roleId: true, role: { select: { deletedAt: true } } },
    });
    const permission = await tx.permission.findFirst({
      where: { id: permissionId, organizationId },
      select: { key: true },
    });
    if (!user || !permission) throw new StaffPermissionError("Staff member or permission not found.");

    if (userId === session.userId && permission.key === MANAGE_USERS && !allowed) {
      throw new StaffPermissionError("You can't remove your own access to manage staff.");
    }

    const rolePermission = await tx.rolePermission.findFirst({
      where: { organizationId, roleId: user.roleId, permissionId },
      select: { permissionId: true },
    });
    const inheritedFromRole = rolePermission !== null && user.role.deletedAt === null;

    const key = { organizationId_userId_permissionId: { organizationId, userId, permissionId } };
    const existing = await tx.userPermissionOverride.findUnique({
      where: key,
      select: { id: true, effect: true, reason: true },
    });

    const effect: OverrideEffect | null = allowed === inheritedFromRole ? null : allowed ? "GRANT" : "REVOKE";
    if (effect === (existing?.effect ?? null)) return; // Already in this state.

    let overrideId = existing?.id;
    if (effect === null) {
      // No row means "inherited from role". The audit log keeps the history.
      await tx.userPermissionOverride.delete({ where: key });
    } else {
      const saved = await tx.userPermissionOverride.upsert({
        where: key,
        create: { organizationId, userId, permissionId, effect, changedByUserId: session.userId },
        update: { effect, reason: null, changedByUserId: session.userId },
        select: { id: true },
      });
      overrideId = saved.id;
    }

    const snapshot = (value: OverrideEffect | null, reason: string | null) => ({
      userId,
      permission: permission.key,
      effect: value,
      inheritedFromRole,
      allowed: value === null ? inheritedFromRole : value === "GRANT",
      reason,
    });
    await recordAuditLog(
      {
        action: "PERMISSION_CHANGE",
        resourceType: "UserPermissionOverride",
        resourceId: overrideId,
        changes: {
          before: snapshot(existing?.effect ?? null, existing?.reason ?? null),
          after: snapshot(effect, null),
        },
      },
      { db: tx, session },
    );
  });
}
