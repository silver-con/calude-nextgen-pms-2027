import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Badge } from "@/src/components/clinical/ui";
import { NoAccess } from "@/src/components/no-access";
import { formatAddress, LOCATION_TYPE_LABELS, timeZoneLabel } from "@/src/lib/location-format";
import { listLocationRows } from "@/src/lib/locations";
import { getStaffAdminSession, MANAGE_USERS } from "@/src/lib/staff";

export const metadata: Metadata = { title: "Locations | NextGen PMS" };

export default function LocationsPage() {
  return (
    <div className="max-w-6xl">
      <Suspense fallback={<h1 className="text-xl font-semibold">Locations</h1>}>
        <Locations />
      </Suspense>
    </div>
  );
}

async function Locations() {
  const session = await getStaffAdminSession();
  if (!session) {
    return (
      <>
        <h1 className="mb-4 text-xl font-semibold">Locations</h1>
        <NoAccess permission={MANAGE_USERS} />
      </>
    );
  }

  const locations = await listLocationRows(session.organizationId);
  return (
    <>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Locations</h1>
          <p className="mt-1 text-sm text-slate-600">
            Select a location to change its details, operating hours and provider shifts.
          </p>
        </div>
        <Link
          href="/admin/locations/new"
          className="rounded-md bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800"
        >
          + Add Location
        </Link>
      </div>
      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full min-w-3xl text-left text-sm">
          <thead className="border-b border-slate-200 text-xs text-slate-500">
            <tr>
              {["Name", "Type", "NPI", "Address", "Time zone", "Status"].map((heading) => (
                <th key={heading} className="px-4 py-2.5 font-medium">
                  {heading}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {locations.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-slate-600">
                  No locations yet.
                </td>
              </tr>
            )}
            {locations.map((location) => (
              <tr key={location.id} className="relative hover:bg-slate-50">
                <td className="px-4 py-3">
                  {/* The stretched ::after makes the whole row clickable. */}
                  <Link
                    href={`/admin/locations/${location.id}`}
                    className="font-medium text-slate-900 after:absolute after:inset-0"
                  >
                    {location.name}
                  </Link>
                </td>
                <td className="px-4 py-3">
                  <Badge
                    className={location.type === "PHYSICAL" ? "bg-slate-200 text-slate-800" : "bg-sky-100 text-sky-900"}
                  >
                    {LOCATION_TYPE_LABELS[location.type]}
                  </Badge>
                </td>
                <td className="px-4 py-3 font-mono text-xs">{location.npi ?? "—"}</td>
                <td className="px-4 py-3 text-slate-700">{formatAddress(location) || "—"}</td>
                <td className="px-4 py-3 whitespace-nowrap text-slate-700">{timeZoneLabel(location.timeZone)}</td>
                <td className="px-4 py-3">
                  <Badge
                    className={location.isActive ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-700"}
                  >
                    {location.isActive ? "Active" : "Inactive"}
                  </Badge>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
