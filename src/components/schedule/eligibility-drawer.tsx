"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { type AppointmentItem, formatLongDate, formatTime, type SavedDay, type ScheduleQuery } from "@/src/lib/appointment-format";
import { EligibilityPanel } from "./eligibility-panel";

/** Checks coverage and sets the expected copay before the patient arrives. */
export function EligibilityDrawer({
  appointment,
  query,
  onSaved,
  onClose,
}: {
  appointment: AppointmentItem;
  query: ScheduleQuery;
  onSaved: (data: SavedDay, notice?: string) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  useLayoutEffect(() => {
    const dialog = ref.current;
    return () => dialog?.close();
  }, []);

  const { patient, date, startTime, timeZone, provider } = appointment;
  return (
    <dialog
      ref={ref}
      aria-labelledby="eligibility-drawer-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="m-0 ml-auto h-dvh max-h-none w-full max-w-lg border-l border-slate-200 bg-white text-slate-900 shadow-xl backdrop:bg-slate-900/40"
    >
      <header className="flex items-start justify-between gap-3 border-b border-slate-200 px-6 py-4">
        <div>
          <h2 id="eligibility-drawer-title" className="text-lg font-semibold">
            Verify Eligibility & Copay
          </h2>
          <p className="text-sm text-slate-600">
            {patient.name} · <span className="font-mono text-xs">{patient.mrn}</span>
          </p>
          <p className="text-xs text-slate-600">
            {formatLongDate(date)}, {formatTime(startTime, timeZone)} with {provider.name}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-md px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100"
        >
          Close
        </button>
      </header>
      <div className="px-6 py-5">
        <EligibilityPanel appointment={appointment} query={query} onSaved={onSaved} />
      </div>
    </dialog>
  );
}
