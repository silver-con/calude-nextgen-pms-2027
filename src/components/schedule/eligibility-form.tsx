"use client";

import { useState } from "react";
import type { AppointmentItem } from "@/src/lib/appointment-format";
import { formatCents } from "@/src/lib/billing-format";
import type { ActionResult } from "@/src/lib/clinical-format";
import { InlineForm, Input } from "../clinical/ui";
import { EligibilityChoice } from "./eligibility-choice";

/** Staff check coverage with the payer themselves, then record what the patient owes. */
export function EligibilityForm<T>({
  appointment,
  action,
  onSaved,
  onClose,
}: {
  appointment: AppointmentItem;
  action: (formData: FormData) => Promise<ActionResult<T>>;
  onSaved: (data: T, notice?: string) => void;
  onClose: () => void;
}) {
  const [due, setDue] = useState("amount");
  const { id, paidCents } = appointment;
  return (
    <div className="mt-3 -mb-2">
      <InlineForm
        id={`eligibility-${id}`}
        title="Verify Eligibility & Set Copay"
        submitLabel={due === "amount" ? "Send Payment Link" : "Confirm Visit"}
        action={action}
        onSaved={onSaved}
        onCancel={onClose}
      >
        {(field) => (
          <>
            <p className="mb-2 text-xs text-slate-700">
              Check the patient&apos;s coverage with the payer, then enter what is due before the visit.
              {paidCents > 0 && ` ${formatCents(paidCents)} is already paid for this visit.`}
            </p>
            <EligibilityChoice error={field.errors.eligibility} defaultValue={field.values.eligibility} />
            <fieldset className="mt-3">
              <legend className="text-xs font-medium text-slate-700">Amount due</legend>
              <div className="flex flex-wrap gap-x-5 gap-y-1">
                {[
                  ["amount", "Copay or balance due"],
                  ["nothing", "Nothing due"],
                ].map(([value, label]) => (
                  <label key={value} className="flex items-center gap-1.5 text-sm text-slate-900">
                    <input
                      type="radio"
                      name="due"
                      value={value}
                      checked={due === value}
                      onChange={() => setDue(value)}
                      className="size-4 accent-teal-700"
                    />
                    {label}
                  </label>
                ))}
              </div>
              {field.errors.due && <p className="mt-1 text-xs text-red-700">{field.errors.due}</p>}
            </fieldset>
            {due === "amount" && (
              <Input
                {...field}
                name="amount"
                label="Amount due ($)"
                required
                inputMode="decimal"
                placeholder="30.00"
                autoComplete="off"
                className="mt-2 max-w-40"
              />
            )}
            {due === "amount" && (
              <p className="mt-2 text-xs text-slate-600">
                This makes a link for you to copy and send. The app doesn&apos;t email or text it.
              </p>
            )}
          </>
        )}
      </InlineForm>
    </div>
  );
}
