"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { Notice } from "../clinical/ui";

/** Confirms signing, or lists what is still missing. */
export function SignDialog({
  missing,
  problems,
  signer,
  otherProvider,
  pending,
  onConfirm,
  onClose,
}: {
  missing: string[];
  /** ICD-10 codes checked for the problem list. */
  problems: string[];
  signer: string;
  /** The visit's provider, when someone else is signing. */
  otherProvider: string | null;
  pending: boolean;
  onConfirm: () => void;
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

  const ready = missing.length === 0;
  return (
    <dialog
      ref={ref}
      aria-labelledby="sign-dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!pending) onClose();
      }}
      className="m-auto w-full max-w-md rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-800 shadow-xl backdrop:bg-slate-900/40"
    >
      <h2 id="sign-dialog-title" className="text-lg font-semibold text-slate-900">
        {ready ? "Sign and close this note?" : "This note isn't ready to sign"}
      </h2>
      {ready ? (
        <div className="mt-3 space-y-3">
          <p>
            Signing as <strong>{signer}</strong>. The note, diagnoses and billing codes can never be changed afterwards.
            Corrections are added as amendments. If the note belongs to an open visit, that visit is marked Completed.
          </p>
          {otherProvider && (
            <Notice tone="info">The provider for this visit is {otherProvider}. The note will show you as the signer.</Notice>
          )}
          {problems.length > 0 && (
            <p>
              Added to the problem list if not already active: <strong>{problems.join(", ")}</strong>.
            </p>
          )}
        </div>
      ) : (
        <div className="mt-3">
          <p>Fill in:</p>
          <ul className="mt-1.5 list-disc space-y-1 pl-5">
            {missing.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      )}
      <div className="mt-6 flex justify-end gap-2">
        <button
          type="button"
          onClick={onClose}
          disabled={pending}
          className="rounded-md px-4 py-2 font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-60"
        >
          {ready ? "Cancel" : "Back to note"}
        </button>
        {ready && (
          <button
            type="button"
            onClick={onConfirm}
            disabled={pending}
            className="rounded-md bg-teal-700 px-4 py-2 font-medium text-white hover:bg-teal-800 disabled:opacity-60"
          >
            {pending ? "Signing…" : "Sign & Close"}
          </button>
        )}
      </div>
    </dialog>
  );
}
