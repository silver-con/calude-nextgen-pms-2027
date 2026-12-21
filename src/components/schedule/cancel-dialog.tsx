"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { type AppointmentItem, formatTime } from "@/src/lib/appointment-format";
import { INPUT_CLASS } from "../form-fields";

/** Confirms a cancellation and takes an optional reason. */
export function CancelDialog({
  appointment,
  onConfirm,
  onClose,
}: {
  appointment: AppointmentItem;
  onConfirm: (reason: string) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState("");
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  useLayoutEffect(() => {
    const dialog = ref.current;
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby="cancel-dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="m-auto w-full max-w-md rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-800 shadow-xl backdrop:bg-slate-900/40"
    >
      <h2 id="cancel-dialog-title" className="text-lg font-semibold text-slate-900">
        Cancel this appointment?
      </h2>
      <p className="mt-2">
        {appointment.patient.name}, {formatTime(appointment.startTime, appointment.timeZone)}. The time becomes free for
        another booking.
      </p>
      <label className="mt-4 block text-xs font-medium text-slate-700">
        Reason (optional)
        <input
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          maxLength={500}
          className={INPUT_CLASS}
        />
      </label>
      <div className="mt-5 flex justify-end gap-2">
        <button
          type="button"
          onClick={onClose}
          className="rounded-md px-3 py-2 font-medium text-slate-700 hover:bg-slate-100"
        >
          Keep appointment
        </button>
        <button
          type="button"
          onClick={() => onConfirm(reason)}
          className="rounded-md bg-red-700 px-3 py-2 font-medium text-white hover:bg-red-800"
        >
          Cancel appointment
        </button>
      </div>
    </dialog>
  );
}
