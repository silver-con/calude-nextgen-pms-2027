"use client";

import { useState } from "react";
import { type OrderRef, signOffAction } from "@/app/(app)/patients/[patientId]/labs/actions";
import { formatDateTime } from "@/src/lib/clinical-format";
import type { LabOrderItem } from "@/src/lib/lab-format";
import { Notice } from "../clinical/ui";
import { INPUT_CLASS } from "../form-fields";
import { type OnSaved, useLabSave } from "./use-lab-save";

/** The provider's sign-off: the form on final results, or who reviewed them. */
export function ReviewBox({
  order,
  orderRef,
  canSign,
  busy,
  timeZone,
  onSaved,
  onDirtyChange,
}: {
  order: LabOrderItem;
  orderRef: OrderRef;
  canSign: boolean;
  /** Another form on this order is open. */
  busy: boolean;
  timeZone: string;
  onSaved: OnSaved;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const [notes, setNotes] = useState("");
  const { pending, errors, save } = useLabSave(onSaved);

  if (order.status === "REVIEWED" && order.reviewedAt) {
    return (
      <section aria-label="Provider review" className="mt-5 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-950">
        <p className="font-semibold">
          ✓ Reviewed by {order.reviewedBy} on {formatDateTime(order.reviewedAt, timeZone)}
        </p>
        {order.reviewNotes && <p className="mt-1 whitespace-pre-wrap">{order.reviewNotes}</p>}
      </section>
    );
  }
  if (order.status !== "FINAL_RESULTS") return null;
  if (!canSign) {
    return (
      <p className="mt-5 rounded-md border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
        Waiting for a prescribing provider&apos;s review.
      </p>
    );
  }
  const id = `review-${order.id}`;
  return (
    <section aria-label="Provider review" className="mt-5 rounded-md border border-blue-200 bg-blue-50/60 px-4 py-3">
      <h3 className="text-sm font-semibold text-slate-900">Provider review</h3>
      {errors.form && <Notice tone="error">{errors.form}</Notice>}
      <label htmlFor={id} className="mt-2 block text-xs font-medium text-slate-700">
        Review notes (optional)
      </label>
      <textarea
        id={id}
        rows={2}
        maxLength={1000}
        value={notes}
        disabled={pending}
        placeholder="e.g. Reviewed with patient; adjust medication"
        onChange={(event) => {
          setNotes(event.target.value);
          onDirtyChange(event.target.value.trim() !== "");
        }}
        className={INPUT_CLASS}
      />
      {errors.reviewNotes && <p className="mt-1 text-xs text-red-700">{errors.reviewNotes}</p>}
      <div className="mt-3 flex flex-wrap items-center justify-end gap-3">
        {busy && <span className="text-xs text-slate-600">Save or close the open form first.</span>}
        <button
          type="button"
          disabled={pending || busy}
          onClick={() => save(() => signOffAction(orderRef, notes))}
          className="rounded-md bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50"
        >
          {pending ? "Saving…" : "Sign Off & Mark Reviewed"}
        </button>
      </div>
    </section>
  );
}
