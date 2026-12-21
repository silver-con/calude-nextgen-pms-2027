"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { startVisitAction } from "@/app/(app)/schedule/actions";
import { formatTime } from "@/src/lib/appointment-format";
import type { DashboardData } from "@/src/lib/dashboard";
import { VISIT_TYPE_LABELS } from "@/src/lib/encounter-format";
import { Badge } from "../clinical/ui";
import { StatusPill } from "../schedule/status-pill";
import { WaitTimer } from "../schedule/wait-timer";

/** Patients roomed and ready, or back from a nurse procedure. The doctor's own come first. */
export function ReadyPatients({
  patients,
  loadedAt,
}: {
  patients: NonNullable<DashboardData["readyPatients"]>;
  loadedAt: string;
}) {
  const router = useRouter();
  const [error, setError] = useState<{ id: string; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  function start(id: string) {
    startTransition(async () => {
      try {
        const result = await startVisitAction(id);
        if (result.ok) router.push(result.data);
        else setError({ id, text: result.errors.form });
      } catch {
        setError({ id, text: "Couldn't reach the server. Check your connection and try again." });
      }
    });
  }
  const waiting = patients.length > 0;
  return (
    <section
      aria-labelledby="ready-title"
      className={`mb-4 rounded-lg border bg-white px-5 py-3.5 ${waiting ? "border-2 border-emerald-600" : "border-slate-200"}`}
    >
      <h2 id="ready-title" className="font-semibold text-slate-900">
        Patients Ready for You ({patients.length})
      </h2>
      {!waiting ? (
        <p className="mt-1 text-sm text-slate-500">Nobody is waiting for a provider.</p>
      ) : (
        <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {patients.map((visit) => (
            <li key={visit.id} className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="text-base font-semibold text-slate-900">
                  {visit.isTelehealth ? "Telehealth" : visit.roomNumber}
                </span>
                <span className="flex flex-wrap items-center justify-end gap-1.5">
                  {visit.status === "READY_FOR_PROVIDER" && visit.statusChangedAt && (
                    <WaitTimer since={visit.statusChangedAt} checkedInAt={visit.checkedInAt} loadedAt={loadedAt} />
                  )}
                  <StatusPill status={visit.status} />
                </span>
              </div>
              {/* No prefetch: opening a note or chart is an audited VIEW. */}
              <Link href={visit.href} prefetch={false} className="font-medium text-teal-800 hover:underline">
                {visit.patient}
              </Link>
              <p className="text-xs text-slate-600">
                {formatTime(visit.startTime, visit.timeZone)} · {VISIT_TYPE_LABELS[visit.visitType]}
              </p>
              <p className="mt-1 text-xs font-medium text-slate-900">{visit.vitals ?? "No vitals recorded at this visit"}</p>
              <p className="mt-1 text-xs">
                {visit.isMine ? (
                  <Badge className="bg-teal-100 text-teal-900">Your patient</Badge>
                ) : (
                  <span className="text-slate-600">{visit.provider}</span>
                )}
              </p>
              {visit.status === "READY_FOR_PROVIDER" && (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => start(visit.id)}
                  className="mt-2 rounded bg-teal-700 px-3 py-1 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                >
                  Start Visit
                </button>
              )}
              {error?.id === visit.id && (
                <p role="alert" className="mt-1 text-xs text-red-700">
                  {error.text}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
