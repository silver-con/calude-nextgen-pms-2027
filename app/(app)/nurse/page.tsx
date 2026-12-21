import type { Metadata } from "next";
import { Suspense } from "react";
import { EmptyState } from "@/src/components/clinical/ui";
import { NoAccess } from "@/src/components/no-access";
import { NurseWorkspace } from "@/src/components/nurse/nurse-workspace";
import { getCurrentSession, getEffectivePermissions } from "@/src/lib/auth";
import { getLocationAccess } from "@/src/lib/location-access";
import { canOpenNurseStation, getNurseAccess, openNurseStation } from "@/src/lib/nurse-station";
import { NURSE_STATION_PERMISSIONS } from "@/src/lib/task-format";

export const metadata: Metadata = { title: "Nurse Station | NextGen PMS" };

export default function NursePage() {
  return (
    <div className="max-w-6xl">
      <Suspense
        fallback={
          <>
            <h1 className="text-xl font-semibold">Nurse Station</h1>
            <p className="mt-4 text-sm text-slate-500">Loading queues…</p>
          </>
        }
      >
        <Station />
      </Suspense>
    </div>
  );
}

async function Station() {
  const session = await getCurrentSession();
  const permissions = session
    ? await getEffectivePermissions(session.userId, session.organizationId)
    : new Set<string>();
  if (!session || !canOpenNurseStation(permissions)) {
    return (
      <>
        <h1 className="mb-4 text-xl font-semibold">Nurse Station</h1>
        <NoAccess permission={NURSE_STATION_PERMISSIONS.join(" or ")} />
      </>
    );
  }
  const locations = await getLocationAccess(session.userId, session.organizationId);
  if (!locations.all && locations.ids.length === 0) {
    return (
      <>
        <h1 className="mb-4 text-xl font-semibold">Nurse Station</h1>
        <EmptyState>You aren&apos;t assigned to any location yet. Ask a clinic admin to add one.</EmptyState>
      </>
    );
  }

  // Records the HIPAA VIEW entry. Later updates on the page record none.
  const station = await openNurseStation(session);
  return (
    // Every load starts fresh; Next.js otherwise keeps the old queues in the browser.
    <NurseWorkspace
      key={`${session.userId}:${station.loadedAt}`}
      initial={station}
      access={getNurseAccess(permissions)}
    />
  );
}
