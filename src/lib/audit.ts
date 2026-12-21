// AuditLog is append-only: the database blocks UPDATE, DELETE and TRUNCATE.
// Never add update or delete helpers here.
import "server-only";
import { isIP } from "node:net";
import { headers } from "next/headers";
import type { AuditAction, Prisma } from "@/app/generated/prisma/client";
import { getCurrentSession, type Session, UnauthorizedError } from "./auth";
import { type DbClient, prisma } from "./prisma";

const USER_AGENT_MAX_LENGTH = 512;

export type AuditEvent = {
  action: AuditAction;
  /** Model name, e.g. "Patient" or "UserPermissionOverride". */
  resourceType: string;
  resourceId?: string;
  /**
   * Values before and after a change. Never include secrets such as
   * passwordHash: audit rows cannot be edited or deleted afterwards.
   */
  changes?: {
    before: Prisma.InputJsonValue | null;
    after: Prisma.InputJsonValue | null;
  };
};

type AuditOptions = {
  /** Pass the transaction client so a change and its audit row are saved together. */
  db?: DbClient;
  /** Defaults to the current session. Needed only outside a request, e.g. in a script. */
  session?: Session;
};

// The hosting proxy must set these headers itself; otherwise clients can fake them.
function getIpAddress(requestHeaders: Headers): string | null {
  const value = requestHeaders.get("x-forwarded-for")?.split(",")[0] ?? requestHeaders.get("x-real-ip");
  const ip = value?.trim().replace(/^::ffff:/i, "");
  return ip && isIP(ip) ? ip : null;
}

async function getRequestInfo() {
  try {
    const requestHeaders = await headers();
    return {
      ipAddress: getIpAddress(requestHeaders),
      userAgent: requestHeaders.get("user-agent")?.slice(0, USER_AGENT_MAX_LENGTH) ?? null,
    };
  } catch (error) {
    // Scripts have no request. Anything else is a real error and must surface.
    if (error instanceof Error && error.message.includes("outside a request scope")) {
      return { ipAddress: null, userAgent: null };
    }
    throw error;
  }
}

/**
 * Appends an AuditLog row for the current user. The organization, user, role,
 * IP address and user agent are filled in automatically. Always await this
 * call, so that a failure to audit is never missed.
 */
export async function recordAuditLog(event: AuditEvent, options: AuditOptions = {}) {
  const db = options.db ?? prisma;
  const session = options.session ?? (await getCurrentSession());
  if (!session) throw new UnauthorizedError();

  const { ipAddress, userAgent } = await getRequestInfo();
  return db.auditLog.create({
    data: {
      organizationId: session.organizationId,
      actorUserId: session.userId,
      actorRole: session.roleName,
      ipAddress,
      userAgent,
      action: event.action,
      resourceType: event.resourceType,
      resourceId: event.resourceId,
      changes: event.changes,
    },
  });
}

/**
 * Records a platform admin's change to a clinic twice: in the platform's own
 * log, naming the user, and in the clinic's log. An entry can only name a user
 * of its own organization, so the clinic's copy has the role but no user.
 */
export async function recordPlatformAuditLog(
  event: AuditEvent,
  { db, session, clinicId }: { db: DbClient; session: Session; clinicId: string },
) {
  const { ipAddress, userAgent } = await recordAuditLog(event, { db, session });
  await db.auditLog.create({
    data: { ...event, organizationId: clinicId, actorUserId: null, actorRole: session.roleName, ipAddress, userAgent },
  });
}

/**
 * Records a change made by the system itself, such as a payment webhook. There
 * is no signed-in user, so `actorRole` says what made the change.
 */
export async function recordSystemAuditLog(
  event: AuditEvent,
  { db, organizationId, actorRole }: { db: DbClient; organizationId: string; actorRole: string },
) {
  await db.auditLog.create({
    data: { ...event, organizationId, actorUserId: null, actorRole, ...(await getRequestInfo()) },
  });
}
