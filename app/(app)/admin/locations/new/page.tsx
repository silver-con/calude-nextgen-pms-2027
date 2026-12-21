import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { NewLocationForm } from "@/src/components/locations/location-form";
import { NoAccess } from "@/src/components/no-access";
import { getOrganizationTimezone } from "@/src/lib/patients";
import { getStaffAdminSession, MANAGE_USERS } from "@/src/lib/staff";

export const metadata: Metadata = { title: "Add location | NextGen PMS" };

export default function NewLocationPage() {
  return (
    <div className="max-w-4xl">
      <Link href="/admin/locations" className="text-sm font-medium text-teal-700 hover:underline">
        ‹ Locations
      </Link>
      <h1 className="mt-3 mb-5 text-xl font-semibold">Add location</h1>
      <Suspense fallback={<p className="text-sm text-slate-500">Loading form…</p>}>
        <NewLocation />
      </Suspense>
    </div>
  );
}

async function NewLocation() {
  const session = await getStaffAdminSession();
  if (!session) return <NoAccess permission={MANAGE_USERS} />;
  return <NewLocationForm defaultTimeZone={await getOrganizationTimezone(session.organizationId)} />;
}
