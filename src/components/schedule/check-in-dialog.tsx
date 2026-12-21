"use client";

import { useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { checkInAction, loadCheckInAction } from "@/app/(app)/schedule/actions";
import type { AppointmentItem, SavedDay, ScheduleQuery } from "@/src/lib/appointment-format";
import { centsToInput, formatCents, formatVisitDate } from "@/src/lib/billing-format";
import { parseCents } from "@/src/lib/billing-input";
import { type ClinicalErrors, formatDateTime } from "@/src/lib/clinical-format";
import { type CheckInInfo, DESK_METHODS, PAYMENT_METHOD_LABELS } from "@/src/lib/payment-format";
import { Notice, SmallButton } from "../clinical/ui";
import { INPUT_CLASS } from "../form-fields";
import { EligibilityPanel, Policies } from "./eligibility-panel";

/** Financial clearance: coverage first, then the copay and any old balance. Saving checks the patient in. */
export function CheckInDialog({
  appointment,
  query,
  onSaved,
  onVerified,
  onClose,
}: {
  appointment: AppointmentItem;
  query: ScheduleQuery;
  onSaved: (data: SavedDay, notice?: string) => void;
  /** Eligibility was saved from here. The popup stays open for the check-in. */
  onVerified: (data: SavedDay) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [info, setInfo] = useState<CheckInInfo | null>(null);
  const [errors, setErrors] = useState<ClinicalErrors>({});
  const [pending, startTransition] = useTransition();
  const { id, patient, paidCents, copayDueCents, timeZone, updatedAt, eligibility, eligibilityStatus } = appointment;
  const [changing, setChanging] = useState(false);
  const expected = eligibility?.expectedCopayCents ?? null;
  // What is still due, until someone types over it.
  const [typedCopay, setTypedCopay] = useState<string | null>(null);
  const copay = typedCopay ?? (expected === null ? "" : centsToInput(copayDueCents));
  const [balance, setBalance] = useState("0.00");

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
  const collectable = balances.filter(({ isCollectable }) => isCollectable);
  const owed = balances.reduce((sum, { balanceDueCents }) => sum + balanceDueCents, 0);
  const total = (parseCents(copay) ?? 0) + (collectable.length > 0 ? (parseCents(balance) ?? 0) : 0);
  const verifying = !eligibilityStatus || changing;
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
      <header className="border-b border-slate-200 px-6 py-4">
        <h2 id="check-in-title" className="text-lg font-semibold">
          Check in {patient.name}
        </h2>
        <p className="text-sm text-slate-600">
          <span className="font-mono text-xs">{patient.mrn}</span> · {appointment.provider.name}
          {paidCents > 0 && ` · ${formatCents(paidCents)} already collected at this visit`}
        </p>
      </header>

      {verifying ? (
        <div className="px-6 py-5">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h3 className="text-sm font-semibold">Step 1: Verify eligibility and copay</h3>
            <SmallButton onClick={() => (changing ? setChanging(false) : onClose())}>{changing ? "Back" : "Close"}</SmallButton>
          </div>
          <EligibilityPanel
            appointment={appointment}
            query={query}
            onSaved={(data) => {
              setChanging(false);
              setTypedCopay(null);
              onVerified(data);
            }}
          />
        </div>
      ) : (
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (!pending && info) submit(new FormData(event.currentTarget));
          }}
        >
          <div className="space-y-5 px-6 py-5">
            {errors.form && <Notice tone="error">{errors.form}</Notice>}
            {!info ? (
              !errors.form && <p className="text-sm text-slate-500">Loading insurance and balances…</p>
            ) : (
              <>
                <div className="flex items-start justify-between gap-3 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-950">
                  <p>
                    <span className="font-semibold">
                      {eligibilityStatus === "SELF_PAY" ? "Self-Pay" : "✓ Verified"}
                      {expected !== null && ` · ${formatCents(expected)} ${eligibilityStatus === "SELF_PAY" ? "due" : "copay"}`}
                    </span>
                    {eligibility && (
                      <span className="block text-xs">
                        {eligibility.checkedBy}, {formatDateTime(eligibility.checkedAt, timeZone)}
                        {eligibility.sandboxTrace && ` · simulated check ${eligibility.sandboxTrace}`}
                      </span>
                    )}
                  </p>
                  <SmallButton disabled={pending} onClick={() => setChanging(true)}>
                    Change
                  </SmallButton>
                </div>
                <Policies policies={info.policies} />
                <Field
                  name="copay"
                  label="Copay collected today ($)"
                  error={errors.copay}
                  hint={`${expected === null ? "" : `Expected: ${formatCents(expected)}. `}Enter 0 if it is covered or waived.`}
                >
                  <input
                    id="check-in-copay"
                    name="copay"
                    value={copay}
                    onChange={(event) => setTypedCopay(event.target.value)}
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
                  <div className="space-y-3 rounded-md border border-red-200 bg-red-50 p-3">
                    <p className="text-sm font-semibold text-red-900">Past balance: {formatCents(owed)}</p>
                    {balances
                      .filter(({ isCollectable }) => !isCollectable)
                      .map((claim) => (
                        <p key={claim.claimId} className="text-xs text-red-900">
                          {claim.claimNumber}, {formatCents(claim.balanceDueCents)}: still open with insurance. Billing moves it to
                          the patient before the desk can collect it.
                        </p>
                      ))}
                    {collectable.length > 0 && (
                      <>
                        <Field name="claimId" label="Claim to pay" error={errors.claimId}>
                          <select id="check-in-claimId" name="claimId" className={INPUT_CLASS}>
                            {collectable.map((claim) => (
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
                          hint="Leave 0 if the patient isn't paying it today."
                        >
                          <input
                            id="check-in-balance"
                            name="balance"
                            value={balance}
                            onChange={(event) => setBalance(event.target.value)}
                            inputMode="decimal"
                            autoComplete="off"
                            aria-invalid={errors.balance || errors.amount ? true : undefined}
                            className={INPUT_CLASS}
                          />
                        </Field>
                      </>
                    )}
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
              {pending ? "Saving…" : total > 0 ? `Collect ${formatCents(total)} & Check In` : "Check In"}
            </button>
          </footer>
        </form>
      )}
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
