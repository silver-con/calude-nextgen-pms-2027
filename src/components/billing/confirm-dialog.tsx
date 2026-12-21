"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { INPUT_CLASS } from "../form-fields";

/** Confirms a step. With `reasonLabel` it also takes a required reason. */
export function ConfirmDialog({
  title,
  children,
  reasonLabel,
  confirmLabel,
  onConfirm,
  onClose,
}: {
  title: string;
  children: React.ReactNode;
  reasonLabel?: string;
  confirmLabel: string;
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
      aria-labelledby="billing-dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="m-auto w-full max-w-md rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-800 shadow-xl backdrop:bg-slate-900/40"
    >
      <h2 id="billing-dialog-title" className="text-lg font-semibold text-slate-900">
        {title}
      </h2>
      <div className="mt-2">{children}</div>
      {reasonLabel && (
        <label className="mt-4 block text-xs font-medium text-slate-700">
          {reasonLabel}
          <span className="text-red-600"> *</span>
          <input value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500} className={INPUT_CLASS} />
        </label>
      )}
      <div className="mt-5 flex justify-end gap-2">
        <button
          type="button"
          onClick={onClose}
          className="rounded-md px-3 py-2 font-medium text-slate-700 hover:bg-slate-100"
        >
          Go back
        </button>
        <button
          type="button"
          disabled={reasonLabel !== undefined && !reason.trim()}
          onClick={() => onConfirm(reason)}
          className="rounded-md bg-red-700 px-3 py-2 font-medium text-white hover:bg-red-800 disabled:opacity-50"
        >
          {confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
