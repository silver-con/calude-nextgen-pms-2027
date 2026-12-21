import type { Metadata } from "next";
import { Suspense } from "react";
import { NoAccess } from "@/src/components/no-access";
import { ScheduleWorkspace } from "@/src/components/schedule/schedule-workspace";
import { parseScheduleQuery } from "@/src/lib/appointment-input";
import { getScheduleAccess, listScheduleLocations, openSchedule, VIEW_SCHEDULE } from "@/src/lib/appointments";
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
  const today = todayIn(await getOrganizationTimezone(organizationId));
  const query = parseScheduleQuery({ date, providerId: provider, locationId: location }, today);
  const [providers, locations] = await Promise.all([
    listProviders(organizationId, query.providerId || null),
    listScheduleLocations(organizationId),
  ]);
  // Records the HIPAA VIEW entry for this day.
  const day = await openSchedule(session, query, access);

  return (
    // Every load starts fresh; Next.js otherwise keeps the old day in the browser.
    <ScheduleWorkspace
      key={`${session.userId}:${new Date().toISOString()}`}
      initial={day}
      query={query}
      today={today}
      access={access}
      currentUserId={session.userId}
      providers={providers}
      locations={locations.filter(({ id, isOpen }) => isOpen || id === query.locationId)}
    />
  );
}
