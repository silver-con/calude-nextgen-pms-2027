import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { LocationAccessCard } from "@/src/components/location-access-card";
import { NoAccess } from "@/src/components/no-access";
import { PermissionGrid } from "@/src/components/permission-grid";
import { StaffDetailsCard } from "@/src/components/staff/staff-details-card";
import { getStaffLocations } from "@/src/lib/location-access";
import { getStaffAdminSession, getStaffPermissions, MANAGE_USERS } from "@/src/lib/staff";
import { getStaffDetails } from "@/src/lib/staff-members";

export const metadata: Metadata = { title: "Staff member | NextGen PMS" };

export default function StaffMemberPage({ params }: PageProps<"/admin/staff/[userId]">) {
  return (
    <div className="max-w-4xl">
      <Link href="/admin/staff" className="text-sm font-medium text-teal-700 hover:underline">
        ‹ All staff
      </Link>
      <Suspense fallback={<p className="mt-4 text-sm text-slate-500">Loading staff member…</p>}>
        <StaffMember params={params} />
      </Suspense>
    </div>
  );
}

async function StaffMember({ params }: Pick<PageProps<"/admin/staff/[userId]">, "params">) {
  const { userId } = await params;
  const session = await getStaffAdminSession();
  if (!session) {
    return (
      <div className="mt-4">
        <NoAccess permission={MANAGE_USERS} />
      </div>
    );
  }

  const [staff, locations, details] = await Promise.all([
    getStaffPermissions(session, userId),
    getStaffLocations(session, userId),
    getStaffDetails(session, userId),
  ]);
  if (!staff || !locations || !details) notFound();

  return (
    <>
      <h1 className="mt-3 text-xl font-semibold">
        {staff.firstName} {staff.lastName}
      </h1>
      <p className="mt-1 mb-5 text-sm text-slate-600">
        {staff.roleName} · {staff.overrideCount} {staff.overrideCount === 1 ? "override" : "overrides"}
        {!details.isActive && " · Deactivated"}
      </p>
      <div className="mb-6 space-y-6">
        <StaffDetailsCard key={staff.id} staff={details} />
        <LocationAccessCard key={`locations-${staff.id}`} userId={staff.id} initial={locations} />
      </div>
      <h2 className="font-semibold">Permissions</h2>
      <p className="mt-0.5 mb-3 text-sm text-slate-600">Changes to these checkboxes save immediately.</p>
      <PermissionGrid key={staff.id} userId={staff.id} categories={staff.categories} />
    </>
  );
}
