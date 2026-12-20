import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { NoAccess } from "@/src/components/no-access";
import { getStaffAdminSession, listStaff, MANAGE_USERS } from "@/src/lib/staff";

export const metadata: Metadata = { title: "Staff & Permissions | NextGen PMS" };

export default function StaffPage() {
  return (
    <div className="max-w-4xl">
      <h1 className="text-xl font-semibold">Staff &amp; Permissions</h1>
      <p className="mt-1 mb-5 text-sm text-slate-600">Select a staff member to change what they can access.</p>
      <Suspense fallback={<p className="text-sm text-slate-500">Loading staff…</p>}>
        <StaffTable />
      </Suspense>
    </div>
  );
}

async function StaffTable() {
  const session = await getStaffAdminSession();
  if (!session) return <NoAccess permission={MANAGE_USERS} />;

  const staff = await listStaff(session.organizationId);
  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-slate-200 text-xs text-slate-500">
          <tr>
            <th className="px-4 py-2.5 font-medium">Name</th>
            <th className="px-4 py-2.5 font-medium">Base role</th>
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
                {!user.isActive && <span className="ml-2 text-xs text-slate-500">Inactive</span>}
                <span className="block text-xs text-slate-500">{user.email}</span>
              </td>
              <td className="px-4 py-3 text-slate-700">{user.role.name}</td>
              <td className="px-4 py-3 text-right tabular-nums">{user._count.permissionOverrides}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
