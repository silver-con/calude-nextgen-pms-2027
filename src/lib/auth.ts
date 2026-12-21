import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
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
  /** May manage clinics at /platform-admin. Such users belong to no clinic. */
  isPlatformAdmin: boolean;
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

/** Who the request comes from. "suspended": a valid user whose clinic is suspended. */
export type SessionState =
  | { status: "active"; session: Session }
  | { status: "suspended"; email: string; organizationName: string }
  | { status: "none" };

// Looked up by email alone because this is what establishes organizationId.
async function findStateByEmail(email: string): Promise<SessionState> {
  const user = await prisma.user.findFirst({
    where: {
      email,
      isActive: true,
      deletedAt: null,
      role: { deletedAt: null },
      organization: { deletedAt: null },
    },
    select: {
      id: true,
      email: true,
      firstName: true,
      lastName: true,
      isPlatformAdmin: true,
      organization: { select: { id: true, name: true, isActive: true, isPlatform: true } },
      role: { select: { id: true, name: true } },
    },
  });
  if (!user) return { status: "none" };
  const { organization } = user;
  if (!organization.isActive) {
    return { status: "suspended", email: user.email, organizationName: organization.name };
  }

  return {
    status: "active",
    session: {
      organizationId: organization.id,
      organizationName: organization.name,
      userId: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      roleId: user.role.id,
      roleName: user.role.name,
      isPlatformAdmin: user.isPlatformAdmin && organization.isPlatform,
    },
  };
}

/**
 * Who is signed in. Until real authentication is built, only the development
 * bypass can sign anyone in, so production always returns "none". Cached per
 * request.
 */
export const getSessionState = cache(async (): Promise<SessionState> => {
  // TODO: real authentication + MFA.
  if (!isDevAuthBypassEnabled()) return { status: "none" };

  const cookieEmail = (await cookies()).get(DEV_USER_COOKIE)?.value.trim().toLowerCase();
  if (cookieEmail) {
    const state = await findStateByEmail(cookieEmail);
    // A suspended user stays suspended. Falling back would sign them in to another clinic.
    if (state.status !== "none") return state;
    console.warn(
      `Dev auth bypass: no active user matches the ${DEV_USER_COOKIE} cookie. Using ${DEFAULT_DEV_USER_EMAIL}.`,
    );
  }

  const state = await findStateByEmail(DEFAULT_DEV_USER_EMAIL);
  if (state.status === "none") {
    throw new Error(`Dev auth bypass: ${DEFAULT_DEV_USER_EMAIL} not found. Run "npx prisma db seed".`);
  }
  return state;
});

/**
 * The signed-in user, or null. Pages and Server Actions use this one: staff of
 * a suspended clinic are sent to /suspended. Route Handlers use getApiSession.
 */
export async function getCurrentSession(): Promise<Session | null> {
  const state = await getSessionState();
  if (state.status === "suspended") redirect("/suspended");
  return state.status === "active" ? state.session : null;
}

/** The signed-in user, or null, also when their clinic is suspended. Never redirects. */
export async function getApiSession(): Promise<Session | null> {
  const state = await getSessionState();
  return state.status === "active" ? state.session : null;
}

/**
 * Permission keys the user actually has: role permissions, plus GRANT
 * overrides, minus REVOKE overrides. Empty for an unknown or inactive user, one
 * from another organization, or one whose organization is suspended.
 */
export async function getEffectivePermissions(
  userId: string,
  organizationId: string,
  db: DbClient = prisma,
): Promise<Set<string>> {
  const user = await db.user.findFirst({
    where: {
      id: userId,
      organizationId,
      isActive: true,
      deletedAt: null,
      organization: { isActive: true, deletedAt: null },
    },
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
