import { formatCents } from "@/src/lib/billing-format";
import type { DashboardData } from "@/src/lib/dashboard";

function Card({ label, value, children }: { label: string; value: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-4 py-3">
      <dt className="text-xs font-medium text-slate-500">{label}</dt>
      <dd className="mt-1 text-2xl font-semibold text-slate-900 tabular-nums">{value}</dd>
      <dd className="mt-0.5 text-xs text-slate-600">{children}</dd>
    </div>
  );
}

/** The top row. A card is left out when the user may not see its numbers. */
export function KpiCards({ schedule, labs, priorAuths, billing }: DashboardData) {
  return (
    <dl aria-label="Clinic summary" className="grid gap-3 sm:grid-cols-2 xl:auto-cols-fr xl:grid-flow-col xl:grid-cols-none">
      {schedule && (
        <Card label="Today's Appointments" value={schedule.appointments.length}>
          {schedule.arrived} checked in or in a room
        </Card>
      )}
      {labs && (
        <Card label="Unreviewed Lab Results" value={labs.total}>
          {labs.abnormal > 0 ? (
            <span className="font-semibold text-amber-800">{labs.abnormal} abnormal</span>
          ) : (
            "None abnormal"
          )}
          {labs.critical > 0 && <span className="font-semibold text-red-700"> ({labs.critical} critical)</span>}
        </Card>
      )}
      {priorAuths && (
        <Card label="Pending Prior Auths" value={priorAuths.submitted + priorAuths.needInfo}>
          {priorAuths.submitted} submitted · {priorAuths.needInfo} need info
        </Card>
      )}
      {billing && (
        <Card
          label="Ready to Bill / Open Balance"
          value={
            <>
              {billing.ready.total} <span className="text-slate-400">·</span> {formatCents(billing.balanceDueCents)}
            </>
          }
        >
          Visits without a claim · balance due
        </Card>
      )}
    </dl>
  );
}
