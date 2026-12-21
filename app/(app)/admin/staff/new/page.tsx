import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { NoAccess } from "@/src/components/no-access";
import { NewStaffForm } from "@/src/components/staff/new-staff-form";
import { getStaffAdminSession, MANAGE_USERS } from "@/src/lib/staff";
import { getNewStaffOptions } from "@/src/lib/staff-members";

export const metadata: Metadata = { title: "Add staff member | NextGen PMS" };

export default function NewStaffPage() {
  return (
    <div className="max-w-4xl">
      <Link href="/admin/staff" className="text-sm font-medium text-teal-700 hover:underline">
        ‹ All staff
      </Link>
      <h1 className="mt-3 mb-5 text-xl font-semibold">Add staff member</h1>
      <Suspense fallback={<p className="text-sm text-slate-500">Loading form…</p>}>
        <NewStaff />
      </Suspense>
    </div>
  );
}

async function NewStaff() {
  const session = await getStaffAdminSession();
  if (!session) return <NoAccess permission={MANAGE_USERS} />;
  // The key empties the form when the role switcher moves to another clinic.
  return <NewStaffForm key={session.organizationId} {...await getNewStaffOptions(session)} />;
}
