"use client";

import { useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { checkInAction, loadCheckInAction } from "@/app/(app)/schedule/actions";
import type { AppointmentItem, SavedDay, ScheduleQuery } from "@/src/lib/appointment-format";
import { formatCents, formatVisitDate } from "@/src/lib/billing-format";
import { type ClinicalErrors, formatIsoDate } from "@/src/lib/clinical-format";
import { COVERAGE_LABELS, PRIORITY_LABELS } from "@/src/lib/patient-format";
import { type CheckInInfo, DESK_METHODS, PAYMENT_METHOD_LABELS } from "@/src/lib/payment-format";
import { Notice } from "../clinical/ui";
import { INPUT_CLASS } from "../form-fields";
import { EligibilityChoice } from "./eligibility-choice";

/** Financial clearance: coverage, copay and any old balance. Saving checks the patient in. */
export function CheckInDialog({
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
  const [info, setInfo] = useState<CheckInInfo | null>(null);
  const [errors, setErrors] = useState<ClinicalErrors>({});
  const [pending, startTransition] = useTransition();
  const { id, patient, paidCents, timeZone, updatedAt } = appointment;

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  useLayoutEffect(() => {
    const dialog = ref.current;
    return () => dialog?.close();
  }, []);
  useEffect(() => {
    let current = true;
    loadCheckInAction(id).then(
      (result) => {
        if (!current) return;
        if (result.ok) setInfo(result.data);
        else setErrors({ form: result.errors.form });
      },
      () => current && setErrors({ form: "Couldn't load insurance and balances. Close this form and try again." }),
    );
    return () => {
      current = false;
    };
  }, [id]);

  function submit(formData: FormData) {
    startTransition(async () => {
      try {
        const result = await checkInAction(query, id, updatedAt, formData);
        if (result.ok) onSaved(result.data, result.notice);
        else setErrors(result.errors);
      } catch {
        setErrors({ form: "Couldn't reach the server. Try again: the payment won't be recorded twice." });
      }
    });
  }

  const balances = info?.balances ?? [];
  const owed = balances.reduce((sum, { balanceDueCents }) => sum + balanceDueCents, 0);
  return (
    <dialog
      ref={ref}
      aria-labelledby="check-in-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!pending) onClose();
      }}
      className="m-auto w-full max-w-lg rounded-lg border border-slate-200 bg-white text-slate-900 shadow-xl backdrop:bg-slate-900/40"
    >
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (!pending && info) submit(new FormData(event.currentTarget));
        }}
      >
        <header className="border-b border-slate-200 px-6 py-4">
          <h2 id="check-in-title" className="text-lg font-semibold">
            Check in {patient.name}
          </h2>
          <p className="text-sm text-slate-600">
            <span className="font-mono text-xs">{patient.mrn}</span> · {appointment.provider.name}
            {paidCents > 0 && ` · ${formatCents(paidCents)} already collected at this visit`}
          </p>
        </header>

        <div className="space-y-5 px-6 py-5">
          {errors.form && <Notice tone="error">{errors.form}</Notice>}
          {!info ? (
            !errors.form && <p className="text-sm text-slate-500">Loading insurance and balances…</p>
          ) : (
            <>
              <section aria-labelledby="check-in-insurance">
                <h3 id="check-in-insurance" className="text-xs font-medium text-slate-700">
                  Insurance on file
                </h3>
                {info.policies.length === 0 ? (
                  <p className="mt-1 text-sm text-slate-900">No active insurance.</p>
                ) : (
                  <ul className="mt-1 space-y-1 text-sm">
                    {info.policies.map((policy) => (
                      <li key={policy.id}>
                        <span className="font-semibold">{PRIORITY_LABELS[policy.priority]}:</span> {policy.payerName}
                        <span className="text-xs text-slate-600">
                          {" "}
                          {[policy.planName ?? COVERAGE_LABELS[policy.coverageType], policy.memberId && `ID ${policy.memberId}`]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                        {policy.endedOn && (
                          <span className="block text-xs font-semibold text-red-700">
                            This policy ended on {formatIsoDate(policy.endedOn)}.
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              <EligibilityChoice error={errors.eligibility} />
              <Field name="copay" label="Copay collected today ($)" error={errors.copay} hint="Enter 0 if it is covered or waived.">
                <input
                  id="check-in-copay"
                  name="copay"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0.00"
                  aria-invalid={errors.copay ? true : undefined}
                  className={INPUT_CLASS}
                />
              </Field>
              {balances.length === 0 ? (
                <p className="text-sm text-slate-700">No unpaid balance from earlier visits.</p>
              ) : (
                <div className="space-y-3 rounded-md border border-amber-300 bg-amber-50 p-3">
                  <p className="text-sm font-semibold text-amber-900">Unpaid balance: {formatCents(owed)}</p>
                  <Field name="claimId" label="Claim to pay" error={errors.claimId}>
                    <select id="check-in-claimId" name="claimId" className={INPUT_CLASS}>
                      {balances.map((claim) => (
                        <option key={claim.claimId} value={claim.claimId}>
                          {claim.claimNumber} · visit {formatVisitDate(claim.visitDate, timeZone)} ·{" "}
                          {formatCents(claim.balanceDueCents)} due
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field
                    name="balance"
                    label="Balance collected today ($)"
                    error={errors.balance ?? errors.amount}
                    hint="Enter 0 if the patient isn't paying it today."
                  >
                    <input
                      id="check-in-balance"
                      name="balance"
                      inputMode="decimal"
                      autoComplete="off"
                      placeholder="0.00"
                      aria-invalid={errors.balance || errors.amount ? true : undefined}
                      className={INPUT_CLASS}
                    />
                  </Field>
                </div>
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                <fieldset>
                  <legend className="text-xs font-medium text-slate-700">Paid by</legend>
                  <div className="mt-2 flex gap-4">
                    {DESK_METHODS.map((value) => (
                      <label key={value} className="flex items-center gap-1.5 text-sm">
                        <input
                          type="radio"
                          name="paymentMethod"
                          value={value}
                          defaultChecked={value === "CARD"}
                          className="size-4 accent-teal-700"
                        />
                        {PAYMENT_METHOD_LABELS[value]}
                      </label>
                    ))}
                  </div>
                  {errors.paymentMethod && <p className="mt-1 text-xs text-red-700">{errors.paymentMethod}</p>}
                </fieldset>
                <Field name="reference" label="Receipt or check number (optional)" error={errors.reference}>
                  <input
                    id="check-in-reference"
                    name="reference"
                    maxLength={100}
                    autoComplete="off"
                    aria-invalid={errors.reference ? true : undefined}
                    className={INPUT_CLASS}
                  />
                </Field>
              </div>
              <p className="text-xs text-slate-600">
                This records money already taken. It doesn&apos;t charge a card. Never type a card number here.
              </p>
            </>
          )}
        </div>

        <footer className="flex justify-end gap-2 border-t border-slate-200 px-6 py-4">
          <button
            type="button"
            disabled={pending}
            onClick={onClose}
            className="rounded-md px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
          >
            Close
          </button>
          <button
            type="submit"
            disabled={pending || !info}
            className="rounded-md bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-60"
          >
            {pending ? "Saving…" : "Confirm & Check In"}
          </button>
        </footer>
      </form>
    </dialog>
  );
}

function Field({
  name,
  label,
  hint,
  error,
  children,
}: {
  name: string;
  label: string;
  hint?: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label htmlFor={`check-in-${name}`} className="text-xs font-medium text-slate-700">
        {label}
      </label>
      {children}
      {hint && !error && <p className="mt-1 text-xs text-slate-600">{hint}</p>}
      {error && (
        <p role="alert" className="mt-1 text-xs text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
