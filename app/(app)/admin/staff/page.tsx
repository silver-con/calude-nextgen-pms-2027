import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Badge } from "@/src/components/clinical/ui";
import { NoAccess } from "@/src/components/no-access";
import { getStaffAdminSession, listStaff, MANAGE_USERS } from "@/src/lib/staff";
import { getStaffName } from "@/src/lib/staff-members";

export const metadata: Metadata = { title: "Staff & Permissions | NextGen PMS" };

export default function StaffPage({ searchParams }: PageProps<"/admin/staff">) {
  return (
    <div className="max-w-4xl">
      <Suspense fallback={<p className="text-sm text-slate-500">Loading staff…</p>}>
        <Staff searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Staff({ searchParams }: Pick<PageProps<"/admin/staff">, "searchParams">) {
  const session = await getStaffAdminSession();
  if (!session) {
    return (
      <>
        <h1 className="mb-5 text-xl font-semibold">Staff &amp; Permissions</h1>
        <NoAccess permission={MANAGE_USERS} />
      </>
    );
  }

  const { created } = await searchParams;
  const [staff, added] = await Promise.all([
    listStaff(session.organizationId),
    getStaffName(session.organizationId, created),
  ]);
  return (
    <>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Staff &amp; Permissions</h1>
          <p className="mt-1 text-sm text-slate-600">
            Select a staff member to change their details and what they can access.
          </p>
        </div>
        <Link
          href="/admin/staff/new"
          className="rounded-md bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800"
        >
          + Add Staff Member
        </Link>
      </div>
      {added && (
        <p
          role="status"
          className="mb-5 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-950"
        >
          <span className="font-semibold">{added.name}</span> was added as {added.roleName}. No invitation email is sent
          yet.
        </p>
      )}
      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 text-xs text-slate-500">
            <tr>
              <th className="px-4 py-2.5 font-medium">Name</th>
              <th className="px-4 py-2.5 font-medium">Base role</th>
              <th className="px-4 py-2.5 font-medium">Status</th>
              <th className="px-4 py-2.5 text-right font-medium">Overrides</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {staff.map((user) => (
              <tr key={user.id} className="relative hover:bg-slate-50">
                <td className="px-4 py-3">
                  {/* The stretched ::after makes the whole row clickable. */}
                  <Link
                    href={`/admin/staff/${user.id}`}
                    className="font-medium text-slate-900 after:absolute after:inset-0"
                  >
                    {user.firstName} {user.lastName}
                  </Link>
                  <span className="block text-xs text-slate-500">{user.email}</span>
                </td>
                <td className="px-4 py-3 text-slate-700">{user.role.name}</td>
                <td className="px-4 py-3">
                  <Badge className={user.isActive ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-700"}>
                    {user.isActive ? "Active" : "Deactivated"}
                  </Badge>
                </td>
                <td className="px-4 py-3 text-right tabular-nums">{user._count.permissionOverrides}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
