import type { Metadata } from "next";
import { Suspense } from "react";
import { EmptyState } from "@/src/components/clinical/ui";
import { NoAccess } from "@/src/components/no-access";
import { ScheduleWorkspace } from "@/src/components/schedule/schedule-workspace";
import { parseScheduleQuery } from "@/src/lib/appointment-input";
import { getScheduleAccess, listScheduleLocations, openSchedule, VIEW_SCHEDULE } from "@/src/lib/appointments";
import { canUseLocation, getLocationAccess, resolveLocationFilter } from "@/src/lib/location-access";
import { todayIn } from "@/src/lib/patient-format";
import { getOrganizationTimezone, getPatientAccess, listProviders } from "@/src/lib/patients";

export const metadata: Metadata = { title: "Schedule | NextGen PMS" };

export default function SchedulePage({ searchParams }: PageProps<"/schedule">) {
  return (
    <div className="max-w-5xl">
      <Suspense
        fallback={
          <>
            <h1 className="text-xl font-semibold">Schedule</h1>
            <p className="mt-4 text-sm text-slate-500">Loading schedule…</p>
          </>
        }
      >
        <Schedule searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Schedule({ searchParams }: Pick<PageProps<"/schedule">, "searchParams">) {
  const { date, provider, location } = await searchParams;
  const allowed = await getPatientAccess(VIEW_SCHEDULE);
  if (!allowed) {
    return (
      <>
        <h1 className="mb-4 text-xl font-semibold">Schedule</h1>
        <NoAccess permission={VIEW_SCHEDULE} />
      </>
    );
  }

  const { session, permissions } = allowed;
  const { organizationId } = session;
  const access = getScheduleAccess(permissions);
  const timeZone = await getOrganizationTimezone(organizationId);
  const today = todayIn(timeZone);
  const locationAccess = await getLocationAccess(session.userId, organizationId);
  if (!locationAccess.all && locationAccess.ids.length === 0) {
    return (
      <>
        <h1 className="mb-4 text-xl font-semibold">Schedule</h1>
        <EmptyState>You aren&apos;t assigned to any location yet. Ask a clinic admin to add one.</EmptyState>
      </>
    );
  }
  const asked = parseScheduleQuery({ date, providerId: provider, locationId: location }, today);
  const query = { ...asked, locationId: resolveLocationFilter(locationAccess, asked.locationId, location === "all") };
  const [providers, locations] = await Promise.all([
    listProviders(organizationId, query.providerId || null),
    listScheduleLocations(organizationId),
  ]);
  // Records the HIPAA VIEW entry for this day.
  const day = await openSchedule(session, query, access, locationAccess);

  return (
    // Every load starts fresh; Next.js otherwise keeps the old day in the browser.
    <ScheduleWorkspace
      key={`${session.userId}:${new Date().toISOString()}`}
      initial={day}
      query={query}
      today={today}
      timeZone={timeZone}
      access={access}
      currentUserId={session.userId}
      providers={providers}
      locations={locations.filter(
        ({ id, isOpen }) => canUseLocation(locationAccess, id) && (isOpen || id === query.locationId),
      )}
      limitedTo={locationAccess.all ? null : { defaultLocationId: locationAccess.defaultId ?? "" }}
    />
  );
}
