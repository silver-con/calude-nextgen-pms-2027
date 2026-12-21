import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AutoRefresh } from "@/src/components/dashboard/auto-refresh";
import { KpiCards } from "@/src/components/dashboard/kpi-cards";
import { ReadyPatients } from "@/src/components/dashboard/ready-patients";
import { RefreshButton } from "@/src/components/dashboard/refresh-button";
import { Workqueues } from "@/src/components/dashboard/workqueues";
import { formatLongDate } from "@/src/lib/appointment-format";
import { getCurrentSession, getEffectivePermissions } from "@/src/lib/auth";
import { loadDashboard } from "@/src/lib/dashboard";

export const metadata: Metadata = { title: "Dashboard | NextGen PMS" };

export default function DashboardPage() {
  return (
    <div className="max-w-6xl">
      <Suspense
        fallback={
          <>
            <h1 className="text-xl font-semibold">Dashboard</h1>
            <p className="mt-4 text-sm text-slate-500">Loading dashboard…</p>
          </>
        }
      >
        <Dashboard />
      </Suspense>
    </div>
  );
}

// Records no VIEW entry: opening a chart, schedule day or claim from here does.
async function Dashboard() {
  const session = await getCurrentSession();
  if (!session) {
    return (
      <>
        <h1 className="text-xl font-semibold">Dashboard</h1>
        <p className="mt-4 text-sm text-slate-600">Sign in to see the dashboard.</p>
      </>
    );
  }

  // Platform admins belong to no clinic, so there is nothing to show here.
  if (session.isPlatformAdmin) redirect("/platform-admin");

  const permissions = await getEffectivePermissions(session.userId, session.organizationId);
  const data = await loadDashboard(session, permissions);
  const isEmpty = !data.schedule && !data.labs && !data.priorAuths && !data.billing;

  return (
    <>
      <AutoRefresh />
      <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Dashboard</h1>
          <p className="text-sm text-slate-600">
            {session.organizationName} · {formatLongDate(data.today)}
          </p>
        </div>
        <RefreshButton />
      </header>
      {isEmpty ? (
        <p className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-600">
          Your account has no dashboard sections. Ask a clinic admin if you need access.
        </p>
      ) : (
        <>
          {data.readyPatients && <ReadyPatients patients={data.readyPatients} loadedAt={data.loadedAt} />}
          <KpiCards {...data} />
          <Workqueues data={data} />
        </>
      )}
    </>
  );
}
