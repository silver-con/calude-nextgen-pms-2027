import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Badge } from "@/src/components/clinical/ui";
import { formatDateTime } from "@/src/lib/clinical-format";
import { getPlatformAdminSession } from "@/src/lib/platform";
import { canManageTeam, loadTeam } from "@/src/lib/platform-team";

export const metadata: Metadata = { title: "Platform Team | NextGen PMS" };

export default function PlatformTeamPage({ searchParams }: PageProps<"/platform-admin/team">) {
  return (
    <div className="max-w-5xl">
      <Suspense fallback={<p className="text-sm text-slate-500">Loading team…</p>}>
        <PlatformTeam searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function PlatformTeam({ searchParams }: Pick<PageProps<"/platform-admin/team">, "searchParams">) {
  const session = await getPlatformAdminSession();
  if (!session) notFound();
  const { created } = await searchParams;
  const { team, timezone, added } = await loadTeam(created);

  return (
    <>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Platform Team</h1>
          <p className="mt-1 text-sm text-slate-600">
            People who run the platform. They belong to no clinic and cannot see patient information.
          </p>
        </div>
        {canManageTeam(session) && (
          <Link
            href="/platform-admin/team/new"
            className="rounded-md bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800"
          >
            + Add Platform Operator
          </Link>
        )}
      </div>
      {added && (
        <p
          role="status"
          className="mb-5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-3 text-sm text-emerald-950"
        >
          <span className="font-semibold">
            {added.firstName} {added.lastName}
          </span>{" "}
          was added as {added.role.name}. No invitation email is sent yet.
        </p>
      )}
      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full min-w-2xl text-left text-sm">
          <thead className="border-b border-slate-200 text-xs text-slate-500">
            <tr>
              {["Name", "Work email", "Role / title", "Status", "Last login"].map((heading) => (
                <th key={heading} className="px-3 py-2.5 font-medium whitespace-nowrap">
                  {heading}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {team.map((user) => (
              <tr key={user.id} className="relative hover:bg-slate-50">
                <td className="px-3 py-3">
                  {/* The stretched ::after makes the whole row clickable. */}
                  <Link
                    href={`/platform-admin/team/${user.id}`}
                    className="font-medium text-slate-900 after:absolute after:inset-0"
                  >
                    {user.firstName} {user.lastName}
                  </Link>
                  {user.id === session.userId && <span className="text-slate-500"> (you)</span>}
                </td>
                <td className="px-3 py-3 text-slate-700">{user.email}</td>
                <td className="px-3 py-3 text-slate-700">{user.role.name}</td>
                <td className="px-3 py-3">
                  <Badge className={user.isActive ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-700"}>
                    {user.isActive ? "Active" : "Deactivated"}
                  </Badge>
                </td>
                <td className="px-3 py-3 whitespace-nowrap text-slate-700 tabular-nums">
                  {user.lastLoginAt ? formatDateTime(user.lastLoginAt.toISOString(), timezone) : "Never"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
