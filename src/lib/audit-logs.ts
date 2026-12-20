// Read-only queries for the audit log viewer. Writing happens in audit.ts.
import "server-only";
import { AuditAction, type Prisma } from "@/app/generated/prisma/client";
import { ForbiddenError, requirePermission, type Session, UnauthorizedError } from "./auth";
import { prisma } from "./prisma";

export const VIEW_AUDIT_LOG = "audit.view";
export const AUDIT_PAGE_SIZE = 25;
export const AUDIT_ACTIONS = Object.values(AuditAction);

const UUID_PATTERN = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export type AuditLogFilters = { action?: AuditAction; staffId?: string };

/** The current session if it may view the audit log, otherwise null. */
export async function getAuditViewerSession(): Promise<Session | null> {
  try {
    return (await requirePermission(VIEW_AUDIT_LOG)).session;
  } catch (error) {
    if (error instanceof ForbiddenError || error instanceof UnauthorizedError) return null;
    throw error;
  }
}

/** Reads filters and page from the URL. Unrecognized values are ignored. */
export function parseAuditLogQuery(query: Record<string, string | string[] | undefined>) {
  const { action, staff, page } = query;
  const filters: AuditLogFilters = {
    action: AUDIT_ACTIONS.find((value) => value === action),
    staffId: typeof staff === "string" && UUID_PATTERN.test(staff) ? staff.toLowerCase() : undefined,
  };
  return { filters, page: typeof page === "string" && /^[1-9]\d{0,8}$/.test(page) ? Number(page) : 1 };
}

/** One page of entries, newest first. A page past the end returns the last page. */
export async function listAuditLogs(session: Session, filters: AuditLogFilters, requestedPage: number) {
  const { organizationId } = session;
  const where: Prisma.AuditLogWhereInput = {
    organizationId,
    action: filters.action,
    actorUserId: filters.staffId,
  };

  const [total, organization, staff] = await Promise.all([
    prisma.auditLog.count({ where }),
    prisma.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { timezone: true } }),
    // Includes inactive and removed staff: their past activity stays in the log.
    prisma.user.findMany({
      where: { organizationId },
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }, { id: "asc" }],
      select: { id: true, firstName: true, lastName: true },
    }),
  ]);

  const pageCount = Math.max(1, Math.ceil(total / AUDIT_PAGE_SIZE));
  const page = Math.min(requestedPage, pageCount);
  const entries = await prisma.auditLog.findMany({
    where,
    // The id breaks ties, so no entry repeats or goes missing between pages.
    orderBy: [{ timestamp: "desc" }, { id: "desc" }],
    skip: (page - 1) * AUDIT_PAGE_SIZE,
    take: AUDIT_PAGE_SIZE,
    select: {
      id: true,
      timestamp: true,
      actorUserId: true,
      actorRole: true,
      action: true,
      resourceType: true,
      resourceId: true,
      changes: true,
    },
  });

  return {
    entries,
    total,
    page,
    pageCount,
    timezone: organization.timezone,
    staff: staff.map(({ id, firstName, lastName }) => ({ id, name: `${firstName} ${lastName}` })),
  };
}
