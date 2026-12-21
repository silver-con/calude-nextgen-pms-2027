// The platform's own team. Every query is limited to the session's
// organization, which must be the platform one, except the check that an email
// is unused. All operators may see the team; only a Platform Super-Admin may
// change it. Each change re-checks that and is saved in one transaction with
// its AuditLog row.
import "server-only";
import type { Prisma } from "@/app/generated/prisma/client";
import { errorText } from "./appointments";
import { ForbiddenError, type Session } from "./auth";
import { PLATFORM_ROLE, PLATFORM_ROLES } from "./clinic-defaults";
import { audit, diff } from "./clinical";
import { PlatformInputError, requirePlatformAdmin, type Tx, UUID_PATTERN } from "./platform";
import type { NewOperatorInput, OperatorDetailsInput } from "./platform-input";
import { prisma } from "./prisma";

const STALE_MESSAGE = "Someone else changed this person after the page loaded. Reload the page to see the latest version.";
const NOT_FOUND = "Platform operator not found.";
// Never says who has it: that would reveal a clinic's staff.
const EMAIL_TAKEN = "This email is already in use.";

const teamOf = (organizationId: string) =>
  ({ organizationId, organization: { isPlatform: true }, deletedAt: null }) satisfies Prisma.UserWhereInput;
const rolesOf = (organizationId: string) =>
  ({
    organizationId,
    organization: { isPlatform: true },
    deletedAt: null,
    name: { in: PLATFORM_ROLES.map(({ name }) => name) },
  }) satisfies Prisma.RoleWhereInput;

// ─── Loading ────────────────────────────────────────────────

/** Whether to offer adding and editing. Saving checks it again. */
export const canManageTeam = ({ isPlatformAdmin, roleName }: Session) => isPlatformAdmin && roleName === PLATFORM_ROLE;

export type OperatorRole = { id: string; name: string };

/** The roles to choose from, Super-Admin first. */
export async function listOperatorRoles(): Promise<OperatorRole[]> {
  const { organizationId } = await requirePlatformAdmin();
  const roles = await prisma.role.findMany({ where: rolesOf(organizationId), select: { id: true, name: true } });
  return PLATFORM_ROLES.flatMap(({ name }) => roles.find((role) => role.name === name) ?? []);
}

/** Every platform operator, and the one just added, if any. */
export async function loadTeam(created: unknown) {
  const { organizationId } = await requirePlatformAdmin();
  const [team, { timezone }] = await Promise.all([
    prisma.user.findMany({
      where: teamOf(organizationId),
      orderBy: { id: "asc" },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        isActive: true,
        lastLoginAt: true,
        role: { select: { name: true } },
      },
    }),
    prisma.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { timezone: true } }),
  ]);
  return { team, timezone, added: team.find(({ id }) => id === created) };
}

export type OperatorDetails = {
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
};

/** Null if there is no such platform operator. */
export async function getOperator(userId: string): Promise<OperatorDetails | null> {
  const session = await requirePlatformAdmin();
  if (!UUID_PATTERN.test(userId)) return null;
  const user = await prisma.user.findFirst({
    where: { ...teamOf(session.organizationId), id: userId },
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
  });
  if (!user) return null;
  const { role, updatedAt, ...details } = user;
  return { ...details, roleName: role.name, isSelf: user.id === session.userId, updatedAt: updatedAt.toISOString() };
}

// ─── Saving ─────────────────────────────────────────────────

const activeSuperAdmins = (organizationId: string) =>
  ({
    ...teamOf(organizationId),
    isActive: true,
    isPlatformAdmin: true,
    role: { name: PLATFORM_ROLE, deletedAt: null },
  }) satisfies Prisma.UserWhereInput;

/**
 * Locks the whole team, in a fixed order, then checks that the user is still a
 * Super-Admin. Changes run one by one, so two Super-Admins cannot remove each
 * other at once and lock everyone out.
 */
async function lockTeam(tx: Tx, { userId, organizationId }: Session) {
  await tx.$queryRaw`
    SELECT "id" FROM "User"
    WHERE "organizationId" = ${organizationId}::uuid
    ORDER BY "id"
    FOR NO KEY UPDATE`;
  if ((await tx.user.count({ where: { ...activeSuperAdmins(organizationId), id: userId } })) === 0) {
    throw new ForbiddenError(PLATFORM_ROLE);
  }
}

async function findRole(tx: Tx, organizationId: string, id: string): Promise<OperatorRole> {
  const role = await tx.role.findFirst({ where: { ...rolesOf(organizationId), id }, select: { id: true, name: true } });
  if (!role) throw new PlatformInputError({ roleId: "Choose a role from the list." });
  return role;
}

/** Adds an active platform operator. Returns the new id. */
export async function createOperator(session: Session, input: NewOperatorInput): Promise<string> {
  const { organizationId } = session;
  try {
    return await prisma.$transaction(async (tx) => {
      await lockTeam(tx, session);
      const role = await findRole(tx, organizationId, input.roleId);
      // Unique on the whole platform, also against removed users. The unique index has the final say.
      if (await tx.user.count({ where: { email: input.email } })) throw new PlatformInputError({ email: EMAIL_TAKEN });

      const data = { ...input, isActive: true, isPlatformAdmin: true };
      const { id } = await tx.user.create({ data: { ...data, organizationId }, select: { id: true } });
      await audit(tx, session, "CREATE", "User", id, { before: null, after: { ...data, role: role.name } });
      return id;
    });
  } catch (error) {
    // Someone took the email between the check and the save.
    const text = errorText(error);
    if (text.includes("P2002") && /email/i.test(text)) throw new PlatformInputError({ email: EMAIL_TAKEN });
    throw error;
  }
}

/** Saves an operator's name, role and status. */
export async function updateOperator(
  session: Session,
  userId: string,
  expectedUpdatedAt: string,
  input: OperatorDetailsInput,
): Promise<void> {
  // Callers pass client input, so check the runtime type too.
  if (typeof userId !== "string" || !UUID_PATTERN.test(userId)) throw new PlatformInputError(NOT_FOUND);
  const { organizationId } = session;

  await prisma.$transaction(async (tx) => {
    await lockTeam(tx, session);
    const user = await tx.user.findFirst({
      where: { ...teamOf(organizationId), id: userId },
      select: {
        firstName: true,
        lastName: true,
        roleId: true,
        isActive: true,
        updatedAt: true,
        role: { select: { name: true } },
      },
    });
    if (!user) throw new PlatformInputError(NOT_FOUND);
    if (user.updatedAt.toISOString() !== expectedUpdatedAt) throw new PlatformInputError(STALE_MESSAGE);

    const roleChanges = input.roleId !== user.roleId;
    const deactivates = user.isActive && !input.isActive;
    const role = roleChanges ? await findRole(tx, organizationId, input.roleId) : user.role;

    if (user.isActive && user.role.name === PLATFORM_ROLE && (deactivates || roleChanges)) {
      const others = await tx.user.count({ where: { ...activeSuperAdmins(organizationId), id: { not: userId } } });
      if (others === 0) {
        throw new PlatformInputError({
          [deactivates ? "status" : "roleId"]:
            "This is the last active Platform Super-Admin. Add or activate another one first.",
        });
      }
    }
    if (userId === session.userId && (roleChanges || input.isActive !== user.isActive)) {
      throw new PlatformInputError("You can't change your own role or status. Ask another Super-Admin to do it.");
    }

    const { keys, changes } = diff(
      {
        firstName: user.firstName,
        lastName: user.lastName,
        roleId: user.roleId,
        role: user.role.name,
        isActive: user.isActive,
      },
      { ...input, role: role.name },
    );
    if (keys.length === 0) return;
    await tx.user.update({ where: { organizationId_id: { organizationId, id: userId } }, data: input });
    await audit(tx, session, "UPDATE", "User", userId, changes);
  });
}
