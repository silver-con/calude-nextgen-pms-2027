"use client";

import { useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { collectPaymentAction, loadOpenBalancesAction } from "@/app/(app)/schedule/actions";
import type { AppointmentItem, SavedDay, ScheduleQuery } from "@/src/lib/appointment-format";
import { centsToInput, formatCents, formatVisitDate } from "@/src/lib/billing-format";
import type { ClinicalErrors } from "@/src/lib/clinical-format";
import {
  DESK_METHODS,
  DESK_TYPES,
  type DeskMethod,
  type DeskType,
  type OpenBalance,
  PAYMENT_METHOD_LABELS,
  PAYMENT_TYPE_LABELS,
} from "@/src/lib/payment-format";
import { Notice } from "../clinical/ui";
import { INPUT_CLASS } from "../form-fields";

/** Records money the front desk has already taken for a visit. */
export function PaymentDrawer({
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
  // One id per open form, so a repeated click can't record the money twice.
  const [requestId] = useState(() => crypto.randomUUID());
  const [type, setType] = useState<DeskType>("COPAY");
  const [method, setMethod] = useState<DeskMethod>("CARD");
  const [amount, setAmount] = useState("");
  const [reference, setReference] = useState("");
  const [claimId, setClaimId] = useState("");
  const [balances, setBalances] = useState<OpenBalance[] | null>(null);
  const [errors, setErrors] = useState<ClinicalErrors>({});
  const [pending, startTransition] = useTransition();
  const { id, patient, paidCents, timeZone } = appointment;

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
    loadOpenBalancesAction(id).then(
      (result) => {
        if (!current) return;
        if (result.ok) setBalances(result.data);
        else setErrors({ form: result.errors.form });
      },
      () => current && setErrors({ form: "Couldn't load earlier balances. Close this form and try again." }),
    );
    return () => {
      current = false;
    };
  }, [id]);

  function chooseClaim(value: string) {
    setClaimId(value);
    const claim = balances?.find((item) => item.claimId === value);
    if (claim) setAmount(centsToInput(claim.balanceDueCents));
  }
  function chooseType(value: DeskType) {
    setType(value);
    if (value === "PREVIOUS_BALANCE" && !claimId && balances?.[0]) chooseClaim(balances[0].claimId);
  }

  function submit() {
    const formData = new FormData();
    for (const [name, value] of Object.entries({ requestId, paymentType: type, paymentMethod: method, amount, reference, claimId })) {
      formData.set(name, value);
    }
    startTransition(async () => {
      try {
        const result = await collectPaymentAction(query, id, formData);
        if (result.ok) onSaved(result.data, result.notice);
        else setErrors(result.errors);
      } catch {
        setErrors({ form: "Couldn't reach the server. Try again: the payment won't be recorded twice." });
      }
    });
  }

  const noBalance = balances !== null && balances.length === 0;

  return (
    <dialog
      ref={ref}
      aria-labelledby="payment-drawer-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!pending) onClose();
      }}
      className="m-0 ml-auto h-dvh max-h-none w-full max-w-md border-l border-slate-200 bg-white text-slate-900 shadow-xl backdrop:bg-slate-900/40"
    >
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (!pending) submit();
        }}
        className="flex min-h-full flex-col"
      >
        <header className="border-b border-slate-200 px-6 py-4">
          <h2 id="payment-drawer-title" className="text-lg font-semibold">
            Collect payment
          </h2>
          <p className="text-sm text-slate-600">
            {patient.name} · <span className="font-mono text-xs">{patient.mrn}</span>
          </p>
          <p className="mt-1 text-xs text-slate-600">Already collected at this visit: {formatCents(paidCents)}</p>
        </header>

        <div className="flex-1 space-y-5 px-6 py-5">
          {errors.form && <Notice tone="error">{errors.form}</Notice>}
          <fieldset>
            <legend className="text-xs font-medium text-slate-700">Payment for</legend>
            <div className="mt-1.5 space-y-1.5">
              {DESK_TYPES.map((value) => (
                <label key={value} className="flex items-center gap-2 text-sm has-disabled:text-slate-400">
                  <input
                    type="radio"
                    name="paymentType"
                    value={value}
                    checked={type === value}
                    disabled={value === "PREVIOUS_BALANCE" && !balances?.length}
                    onChange={() => chooseType(value)}
                    className="size-4 accent-teal-700"
                  />
                  {PAYMENT_TYPE_LABELS[value]}
                  {value === "PREVIOUS_BALANCE" && noBalance && <span className="text-xs">(no earlier balance due)</span>}
                </label>
              ))}
            </div>
            {errors.paymentType && <p className="mt-1 text-xs text-red-700">{errors.paymentType}</p>}
          </fieldset>
          {type === "PREVIOUS_BALANCE" && (
            <Field name="claimId" label="Claim to pay" error={errors.claimId}>
              <select
                id="payment-claimId"
                value={claimId}
                aria-invalid={errors.claimId ? true : undefined}
                onChange={(event) => chooseClaim(event.target.value)}
                className={INPUT_CLASS}
              >
                <option value="">Choose…</option>
                {balances?.map((claim) => (
                  <option key={claim.claimId} value={claim.claimId}>
                    {claim.claimNumber} · visit {formatVisitDate(claim.visitDate, timeZone)} ·{" "}
                    {formatCents(claim.balanceDueCents)} due
                  </option>
                ))}
              </select>
            </Field>
          )}
          <Field name="amount" label="Amount ($)" error={errors.amount}>
            <input
              id="payment-amount"
              value={amount}
              inputMode="decimal"
              autoComplete="off"
              placeholder="30.00"
              aria-invalid={errors.amount ? true : undefined}
              onChange={(event) => setAmount(event.target.value)}
              className={INPUT_CLASS}
            />
          </Field>
          <fieldset>
            <legend className="text-xs font-medium text-slate-700">Method</legend>
            <div className="mt-1.5 flex gap-5">
              {DESK_METHODS.map((value) => (
                <label key={value} className="flex items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name="paymentMethod"
                    value={value}
                    checked={method === value}
                    onChange={() => setMethod(value)}
                    className="size-4 accent-teal-700"
                  />
                  {PAYMENT_METHOD_LABELS[value]}
                </label>
              ))}
            </div>
            {errors.paymentMethod && <p className="mt-1 text-xs text-red-700">{errors.paymentMethod}</p>}
          </fieldset>
          <Field
            name="reference"
            label={method === "CHECK" ? "Check number (optional)" : "Receipt number (optional)"}
            error={errors.reference}
          >
            <input
              id="payment-reference"
              value={reference}
              maxLength={100}
              autoComplete="off"
              aria-invalid={errors.reference ? true : undefined}
              onChange={(event) => setReference(event.target.value)}
              className={INPUT_CLASS}
            />
          </Field>
          <p className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
            This records money already taken. It doesn&apos;t charge a card. Never type a card number here. A saved payment
            can&apos;t be edited or deleted.
          </p>
        </div>

        <footer className="sticky bottom-0 flex justify-end gap-2 border-t border-slate-200 bg-white px-6 py-4">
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
            disabled={pending}
            className="rounded-md bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-60"
          >
            {pending ? "Saving…" : `Record ${PAYMENT_METHOD_LABELS[method]} Payment`}
          </button>
        </footer>
      </form>
    </dialog>
  );
}

function Field({
  name,
  label,
  error,
  children,
}: {
  name: string;
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label htmlFor={`payment-${name}`} className="text-xs font-medium text-slate-700">
        {label}
      </label>
      {children}
      {error && (
        <p role="alert" className="mt-1 text-xs text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
