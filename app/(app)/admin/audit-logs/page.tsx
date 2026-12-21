import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import type { AuditAction } from "@/app/generated/prisma/client";
import { AuditChanges } from "@/src/components/audit-changes";
import { AuditLogFilters } from "@/src/components/audit-log-filters";
import { NoAccess } from "@/src/components/no-access";
import {
  AUDIT_ACTIONS,
  AUDIT_PAGE_SIZE,
  type AuditLogFilters as Filters,
  getAuditViewerSession,
  listAuditLogs,
  parseAuditLogQuery,
  VIEW_AUDIT_LOG,
} from "@/src/lib/audit-logs";
import { PLATFORM_NAME, PLATFORM_ROLE } from "@/src/lib/clinic-defaults";

export const metadata: Metadata = { title: "Audit Logs | NextGen PMS" };

const ACTION_STYLES: Record<AuditAction, string> = {
  VIEW: "bg-slate-100 text-slate-700",
  CREATE: "bg-emerald-100 text-emerald-800",
  UPDATE: "bg-sky-100 text-sky-800",
  EXPORT: "bg-violet-100 text-violet-800",
  LOGIN_SUCCESS: "bg-teal-100 text-teal-800",
  LOGIN_FAILED: "bg-red-100 text-red-800",
  PERMISSION_CHANGE: "bg-amber-100 text-amber-900",
};

export default function AuditLogsPage({ searchParams }: PageProps<"/admin/audit-logs">) {
  return (
    <div className="max-w-6xl">
      <h1 className="text-xl font-semibold">Audit Logs</h1>
      <Suspense fallback={<p className="mt-1 text-sm text-slate-500">Loading audit log…</p>}>
        <AuditLogTable searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function AuditLogTable({ searchParams }: Pick<PageProps<"/admin/audit-logs">, "searchParams">) {
  const query = await searchParams;
  const session = await getAuditViewerSession();
  if (!session) {
    return (
      <div className="mt-4">
        <NoAccess permission={VIEW_AUDIT_LOG} />
      </div>
    );
  }

  const { filters, page: requestedPage } = parseAuditLogQuery(query);
  const { entries, total, page, pageCount, timezone, staff } = await listAuditLogs(session, filters, requestedPage);
  const staffNames = new Map(staff.map(({ id, name }) => [id, name]));
  const dateFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: timezone });
  const timeFormat = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    timeZoneName: "short",
    timeZone: timezone,
  });
  const firstShown = (page - 1) * AUDIT_PAGE_SIZE + 1;

  return (
    <>
      <p className="mt-1 mb-5 text-sm text-slate-600">
        Read-only record of activity in {session.organizationName}. Times are in {timezone}.
      </p>
      <AuditLogFilters filters={filters} actions={AUDIT_ACTIONS} staff={staff} />
      {entries.length === 0 ? (
        <p className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-600">
          No audit entries match these filters.
        </p>
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="w-full min-w-3xl text-left text-sm">
              <thead className="border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Time</th>
                  <th className="px-4 py-2.5 font-medium">Actor</th>
                  <th className="px-4 py-2.5 font-medium">Action</th>
                  <th className="px-4 py-2.5 font-medium">Resource</th>
                  <th className="px-4 py-2.5 font-medium">Changes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {entries.map((entry) => (
                  <tr key={entry.id} className="align-top">
                    <td className="px-4 py-3 whitespace-nowrap tabular-nums">
                      <time dateTime={entry.timestamp.toISOString()}>
                        {dateFormat.format(entry.timestamp)}
                        <span className="block text-xs text-slate-500">{timeFormat.format(entry.timestamp)}</span>
                      </time>
                    </td>
                    <td className="px-4 py-3">
                      {(entry.actorUserId && staffNames.get(entry.actorUserId)) ??
                        (entry.actorRole === PLATFORM_ROLE ? PLATFORM_NAME : "Unknown user")}
                      <span className="block text-xs text-slate-500">{entry.actorRole}</span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${ACTION_STYLES[entry.action]}`}>
                        {entry.action}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {entry.resourceType}
                      <span className="block max-w-44 text-xs break-all text-slate-500">{entry.resourceId}</span>
                    </td>
                    <td className="px-4 py-3">
                      <AuditChanges changes={entry.changes} staffNames={staffNames} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <nav aria-label="Pages" className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600">
            <p>
              Showing {firstShown}–{firstShown + entries.length - 1} of {total}
            </p>
            <div className="flex items-center gap-4">
              <PageLink filters={filters} page={page - 1} enabled={page > 1}>
                ‹ Newer
              </PageLink>
              <span>
                Page {page} of {pageCount}
              </span>
              <PageLink filters={filters} page={page + 1} enabled={page < pageCount}>
                Older ›
              </PageLink>
            </div>
          </nav>
        </>
      )}
    </>
  );
}

function PageLink({
  filters,
  page,
  enabled,
  children,
}: {
  filters: Filters;
  page: number;
  enabled: boolean;
  children: React.ReactNode;
}) {
  if (!enabled) return <span className="text-slate-400">{children}</span>;

  const query = new URLSearchParams();
  if (filters.action) query.set("action", filters.action);
  if (filters.staffId) query.set("staff", filters.staffId);
  query.set("page", String(page));
  return (
    <Link href={`/admin/audit-logs?${query}`} className="font-medium text-teal-700 hover:underline">
      {children}
    </Link>
  );
}
