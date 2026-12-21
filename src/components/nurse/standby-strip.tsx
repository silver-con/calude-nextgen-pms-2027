import { formatTime, ROOMED } from "@/src/lib/appointment-format";
import type { NurseStation, NurseVisit } from "@/src/lib/task-format";
import { StatusPill } from "../schedule/status-pill";

const BEFORE_ARRIVAL = ["PENDING_ELIGIBILITY", "AWAITING_PAYMENT", "SCHEDULED", "CONFIRMED"];

/** Today's lineup at a glance. Visits left open on other days appear only in the queues. */
export function StandbyStrip({ visits, rooms }: { visits: NurseVisit[]; rooms: NurseStation["rooms"] }) {
  const today = visits.filter(({ otherDay }) => otherDay === null);
  // Any day: a visit left in a room yesterday still holds it.
  const used = new Set(visits.filter(({ status }) => ROOMED.includes(status)).map(({ roomId }) => roomId));
  const facts: [string, React.ReactNode][] = [
    ["Still to arrive", today.filter((visit) => !visit.isTelehealth && BEFORE_ARRIVAL.includes(visit.status)).length],
    ["In waiting room", visits.filter((visit) => !visit.isTelehealth && visit.status === "CHECKED_IN").length],
    ["Telehealth today", today.filter(({ isTelehealth }) => isTelehealth).length],
    ["Rooms in use", `${rooms.filter(({ id }) => used.has(id)).length} of ${rooms.length}`],
  ];
  return (
    <section aria-labelledby="standby-title" className="rounded-lg border border-slate-200 bg-white px-5 py-3.5">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
        <h2 id="standby-title" className="font-semibold text-slate-900">
          Standby Today
        </h2>
        <dl className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
          {facts.map(([label, value]) => (
            <div key={label} className="flex gap-1.5">
              <dt className="text-slate-600">{label}</dt>
              <dd className="font-semibold text-slate-900 tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
      {today.length === 0 ? (
        <p className="mt-2 text-sm text-slate-500">No appointments today.</p>
      ) : (
        <ul tabIndex={0} aria-label="Today's appointments" className="mt-3 flex gap-2 overflow-x-auto pb-1">
          {today.map((visit) => (
            <li key={visit.id} className="w-44 shrink-0 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
              <p className="flex justify-between gap-2 text-xs text-slate-600">
                <span className="font-semibold text-slate-900 tabular-nums">{formatTime(visit.startTime, visit.timeZone)}</span>
                <span className="truncate">{visit.isTelehealth ? "Telehealth" : visit.roomNumber}</span>
              </p>
              <p className="my-0.5 truncate font-medium text-slate-900">{visit.patient.name}</p>
              <StatusPill status={visit.status} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
