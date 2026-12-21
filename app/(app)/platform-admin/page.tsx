import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Badge } from "@/src/components/clinical/ui";
import { ClinicSearch } from "@/src/components/platform/clinic-search";
import { StatusButton } from "@/src/components/platform/status-button";
import { SwitchButton } from "@/src/components/platform/switch-button";
import { isDevAuthBypassEnabled } from "@/src/lib/auth";
import { timeZoneLabel } from "@/src/lib/location-format";
import { CLINIC_PAGE_SIZE, getPlatformAdminSession, loadPlatform, parsePlatformQuery } from "@/src/lib/platform";

export const metadata: Metadata = { title: "Platform Admin | NextGen PMS" };

export default function PlatformAdminPage({ searchParams }: PageProps<"/platform-admin">) {
  return (
    <div className="max-w-7xl">
      <Suspense fallback={<p className="text-sm text-slate-500">Loading…</p>}>
        <PlatformAdmin searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function PlatformAdmin({ searchParams }: Pick<PageProps<"/platform-admin">, "searchParams">) {
  if (!(await getPlatformAdminSession())) notFound();

  const query = parsePlatformQuery(await searchParams);
  const { totals, clinics, matching, page, pageCount, timezone, created } = await loadPlatform(query);
  const canSwitch = isDevAuthBypassEnabled();
  const createdDate = new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: timezone,
  });
  const tiles = [
    { label: "Total clinics", value: totals.total },
    { label: "Active clinics", value: totals.active },
    { label: "Suspended clinics", value: totals.suspended },
    { label: "Active staff seats", value: totals.staff },
    { label: "Active locations", value: totals.locations },
  ];
  const firstShown = (page - 1) * CLINIC_PAGE_SIZE + 1;

  return (
    <>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Platform Admin</h1>
          <p className="mt-1 text-sm text-slate-600">Every clinic on the platform. No patient information is shown here.</p>
        </div>
        <Link
          href="/platform-admin/organizations/new"
          className="rounded-md bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800"
        >
          + New Clinic
        </Link>
      </div>

      {created && (
        <div role="status" className="mb-5 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950">
          <p className="font-semibold">{created.name} is ready to use.</p>
          <p className="mt-1">
            Its fee schedule has 10 sample prices. The clinic must review them in Billing › Fee Schedule before sending
            any claims.
          </p>
          {canSwitch && (
            <p className="mt-3 flex items-center gap-2">
              <SwitchButton clinicId={created.id} name={created.name} />
            </p>
          )}
        </div>
      )}

      <dl
        aria-label="Platform totals"
        className="mb-5 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-slate-200 bg-slate-200 lg:grid-cols-5"
      >
        {tiles.map(({ label, value }) => (
          <div key={label} className="bg-white px-4 py-3 last:max-lg:col-span-2">
            <dt className="text-xs font-medium text-slate-500">{label}</dt>
            <dd className="mt-1 text-lg font-semibold text-slate-900 tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>

      <ClinicSearch q={query.q} />

      {clinics.length === 0 ? (
        <p className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-600">
          {query.q ? "No clinics match this search." : "No clinics yet."}
        </p>
      ) : (
        <>
          {/* relative: keeps the buttons' screen reader text inside the scroll area. */}
          <div className="relative overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="w-full min-w-4xl text-left text-sm">
              <thead className="border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  {["Organization", "Type 2 NPI", "Tax ID", "Time zone", "Locations", "Staff", "Status", "Created", "Actions"].map(
                    (heading) => (
                      <th key={heading} className="px-3 py-2.5 font-medium whitespace-nowrap">
                        {heading}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {clinics.map((clinic) => (
                  <tr key={clinic.id} className="hover:bg-slate-50">
                    <td className="px-3 py-3 font-medium text-slate-900">{clinic.name}</td>
                    <td className="px-3 py-3 font-mono text-xs">{clinic.npi ?? "—"}</td>
                    <td className="px-3 py-3 font-mono text-xs whitespace-nowrap">{clinic.taxId ?? "—"}</td>
                    <td className="px-3 py-3 whitespace-nowrap text-slate-700">{timeZoneLabel(clinic.timezone)}</td>
                    <td className="px-3 py-3 tabular-nums">{clinic.locations}</td>
                    <td className="px-3 py-3 tabular-nums">{clinic.staff}</td>
                    <td className="px-3 py-3">
                      <Badge className={clinic.isActive ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-800"}>
                        {clinic.isActive ? "Active" : "Suspended"}
                      </Badge>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap tabular-nums">{createdDate.format(clinic.createdAt)}</td>
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-2 whitespace-nowrap">
                        <StatusButton clinicId={clinic.id} name={clinic.name} isActive={clinic.isActive} />
                        {canSwitch && <SwitchButton clinicId={clinic.id} name={clinic.name} />}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <nav aria-label="Pages" className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600">
            <p>
              Showing {firstShown}–{firstShown + clinics.length - 1} of {matching}
            </p>
            {pageCount > 1 && (
              <div className="flex items-center gap-4">
                <PageLink q={query.q} page={page - 1} enabled={page > 1}>
                  ‹ Previous
                </PageLink>
                <span>
                  Page {page} of {pageCount}
                </span>
                <PageLink q={query.q} page={page + 1} enabled={page < pageCount}>
                  Next ›
                </PageLink>
              </div>
            )}
          </nav>
        </>
      )}
    </>
  );
}

function PageLink({ q, page, enabled, children }: { q: string; page: number; enabled: boolean; children: React.ReactNode }) {
  if (!enabled) return <span className="text-slate-400">{children}</span>;
  const query = new URLSearchParams(q ? { q, page: String(page) } : { page: String(page) });
  return (
    <Link href={`/platform-admin?${query}`} className="font-medium text-teal-700 hover:underline">
      {children}
    </Link>
  );
}
