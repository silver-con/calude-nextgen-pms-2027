import "server-only";
import { cookies } from "next/headers";
import { cache } from "react";
import { type DbClient, prisma } from "./prisma";

/** Development only: holds the email of the staff user to act as. */
export const DEV_USER_COOKIE = "dev_user_email";
const DEFAULT_DEV_USER_EMAIL = "maria.gonzalez@democlinic.local";

export type Session = {
  organizationId: string;
  organizationName: string;
  userId: string;
  email: string;
  firstName: string;
  lastName: string;
  roleId: string;
  roleName: string;
};

/** Nobody is signed in. Respond with `status`. */
export class UnauthorizedError extends Error {
  readonly name = "UnauthorizedError";
  readonly status = 401;

  constructor() {
    super("Unauthorized: no signed-in user");
  }
}

/** The user is signed in but lacks a permission. Respond with `status`. */
export class ForbiddenError extends Error {
  readonly name = "ForbiddenError";
  readonly status = 403;

  constructor(readonly permissionKey: string) {
    super(`Forbidden: missing permission "${permissionKey}"`);
  }
}

export function isDevAuthBypassEnabled() {
  return process.env.NODE_ENV === "development" && process.env.DEV_AUTH_BYPASS === "true";
}

// Looked up by email alone because this is what establishes organizationId.
async function findSessionByEmail(email: string): Promise<Session | null> {
  const user = await prisma.user.findFirst({
    where: {
      email,
      isActive: true,
      deletedAt: null,
      role: { deletedAt: null },
      organization: { isActive: true, deletedAt: null },
    },
    select: {
      id: true,
      email: true,
      firstName: true,
      lastName: true,
      organization: { select: { id: true, name: true } },
      role: { select: { id: true, name: true } },
    },
  });
  if (!user) return null;

  return {
    organizationId: user.organization.id,
    organizationName: user.organization.name,
    userId: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    roleId: user.role.id,
    roleName: user.role.name,
  };
}

/**
 * The signed-in user, or null. Until real authentication is built, only the
 * development bypass can sign anyone in, so production always returns null.
 * Cached per request.
 */
export const getCurrentSession = cache(async (): Promise<Session | null> => {
  // TODO: real authentication + MFA.
  if (!isDevAuthBypassEnabled()) return null;

  const cookieEmail = (await cookies()).get(DEV_USER_COOKIE)?.value.trim().toLowerCase();
  if (cookieEmail) {
    const session = await findSessionByEmail(cookieEmail);
    if (session) return session;
    console.warn(
      `Dev auth bypass: no active user matches the ${DEV_USER_COOKIE} cookie. Using ${DEFAULT_DEV_USER_EMAIL}.`,
    );
  }

  const session = await findSessionByEmail(DEFAULT_DEV_USER_EMAIL);
  if (!session) {
    throw new Error(`Dev auth bypass: ${DEFAULT_DEV_USER_EMAIL} not found. Run "npx prisma db seed".`);
  }
  return session;
});

/**
 * Permission keys the user actually has: role permissions, plus GRANT
 * overrides, minus REVOKE overrides. Empty for an unknown or inactive user, or
 * one from another organization.
 */
export async function getEffectivePermissions(
  userId: string,
  organizationId: string,
  db: DbClient = prisma,
): Promise<Set<string>> {
  const user = await db.user.findFirst({
    where: { id: userId, organizationId, isActive: true, deletedAt: null },
    select: {
      role: {
        select: {
          deletedAt: true,
          permissions: {
            where: { organizationId },
            select: { permission: { select: { key: true } } },
          },
        },
      },
      permissionOverrides: {
        where: { organizationId },
        select: { effect: true, permission: { select: { key: true } } },
      },
    },
  });
  if (!user) return new Set();

  const rolePermissions = user.role.deletedAt ? [] : user.role.permissions;
  const keys = new Set(rolePermissions.map(({ permission }) => permission.key));
  for (const { effect, permission } of user.permissionOverrides) {
    if (effect === "GRANT") keys.add(permission.key);
    else keys.delete(permission.key);
  }
  return keys;
}

/**
 * Returns the session and its permissions when the current user has the given
 * permission. Otherwise throws UnauthorizedError (401) or ForbiddenError (403).
 */
export async function requirePermission(
  permissionKey: string,
): Promise<{ session: Session; permissions: Set<string> }> {
  const session = await getCurrentSession();
  if (!session) throw new UnauthorizedError();

  const permissions = await getEffectivePermissions(session.userId, session.organizationId);
  if (!permissions.has(permissionKey)) throw new ForbiddenError(permissionKey);
  return { session, permissions };
}
