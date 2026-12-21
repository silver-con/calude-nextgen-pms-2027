import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { HoursEditor } from "@/src/components/locations/hours-editor";
import { EditLocationForm } from "@/src/components/locations/location-form";
import { ProviderShifts } from "@/src/components/locations/provider-shifts";
import { RoomsCard } from "@/src/components/locations/rooms-card";
import { NoAccess } from "@/src/components/no-access";
import { LOCATION_TYPE_LABELS, timeZoneLabel } from "@/src/lib/location-format";
import { getLocationDetail } from "@/src/lib/locations";
import { getOrganizationTimezone, listProviders } from "@/src/lib/patients";
import { listRooms } from "@/src/lib/rooms";
import { getStaffAdminSession, MANAGE_USERS } from "@/src/lib/staff";

export const metadata: Metadata = { title: "Edit location | NextGen PMS" };

export default function LocationPage({ params }: PageProps<"/admin/locations/[locationId]">) {
  return (
    <div className="max-w-4xl">
      <Link href="/admin/locations" className="text-sm font-medium text-teal-700 hover:underline">
        ‹ Locations
      </Link>
      <Suspense fallback={<p className="mt-4 text-sm text-slate-500">Loading location…</p>}>
        <LocationDetails params={params} />
      </Suspense>
    </div>
  );
}

async function LocationDetails({ params }: Pick<PageProps<"/admin/locations/[locationId]">, "params">) {
  const { locationId } = await params;
  const session = await getStaffAdminSession();
  if (!session) {
    return (
      <div className="mt-4">
        <NoAccess permission={MANAGE_USERS} />
      </div>
    );
  }

  const { organizationId } = session;
  const [location, providers, defaultTimeZone] = await Promise.all([
    getLocationDetail(organizationId, locationId),
    listProviders(organizationId),
    getOrganizationTimezone(organizationId),
  ]);
  if (!location) notFound();
  // Telehealth visits never use a room.
  const rooms = location.type === "PHYSICAL" ? await listRooms(organizationId, location.id) : null;

  return (
    <>
      <h1 className="mt-3 text-xl font-semibold">{location.name}</h1>
      <p className="mt-1 mb-5 text-sm text-slate-600">
        {LOCATION_TYPE_LABELS[location.type]} · {timeZoneLabel(location.timeZone)} time ·{" "}
        {location.isActive ? "Active" : "Inactive"}
      </p>
      <div className="space-y-5">
        <EditLocationForm location={location} defaultTimeZone={defaultTimeZone} />
        <HoursEditor location={location} />
        {rooms && <RoomsCard locationId={location.id} isOpen={location.isActive} rooms={rooms} />}
        <ProviderShifts location={location} providers={providers} />
      </div>
    </>
  );
}
