"use client";

import { useEffect, useState, useTransition } from "react";
import { loadEligibilityAction, runSandboxCheckAction, saveEligibilityAction } from "@/app/(app)/schedule/actions";
import { type AppointmentItem, ELIGIBILITY_LABELS, type SavedDay, type ScheduleQuery, TONES } from "@/src/lib/appointment-format";
import { centsToInput, formatCents } from "@/src/lib/billing-format";
import { parseCents } from "@/src/lib/billing-input";
import { type ClinicalErrors, formatDateTime, formatIsoDate } from "@/src/lib/clinical-format";
import { COVERAGE_LABELS, PRIORITY_LABELS } from "@/src/lib/patient-format";
import { COPAY_LABELS, type CopayKind, type EligibilityInfo, type EligibilityResponse, type PolicyInfo } from "@/src/lib/payment-format";
import { Badge, Notice } from "../clinical/ui";
import { INPUT_CLASS } from "../form-fields";
import { EligibilityChoice } from "./eligibility-choice";

type Tab = "sandbox" | "manual";
const UNREACHABLE = "Couldn't reach the server. Check your connection and try again.";

/** The simulated clearinghouse check and manual verification. Used by the drawer and the check-in popup. */
export function EligibilityPanel({
  appointment,
  query,
  onSaved,
}: {
  appointment: AppointmentItem;
  query: ScheduleQuery;
  onSaved: (data: SavedDay, notice?: string) => void;
}) {
  const { id, updatedAt, isTelehealth, eligibility, eligibilityStatus, timeZone } = appointment;
  const [info, setInfo] = useState<EligibilityInfo | null>(null);
  const [tab, setTab] = useState<Tab>("sandbox");
  const [answer, setAnswer] = useState<EligibilityResponse | null>(null);
  const [copayKind, setCopayKind] = useState<CopayKind | null>(null);
  const saved = eligibility?.expectedCopayCents ?? null;
  const [copay, setCopay] = useState(saved === null ? "" : centsToInput(saved));
  const [errors, setErrors] = useState<ClinicalErrors>({});
  const [checking, startChecking] = useTransition();
  const [saving, startSaving] = useTransition();
  const busy = checking || saving;

  useEffect(() => {
    let current = true;
    loadEligibilityAction(id).then(
      (result) => {
        if (!current) return;
        if (result.ok) {
          setInfo(result.data);
          if (!result.data.canUseSandbox) setTab("manual");
        } else setErrors({ form: result.errors.form });
      },
      () => current && setErrors({ form: "Couldn't load the insurance on file. Close this form and try again." }),
    );
    return () => {
      current = false;
    };
  }, [id]);

  function chooseCopay(kind: CopayKind, response: EligibilityResponse) {
    const found = response.copays.find((item) => item.kind === kind);
    if (!found) return;
    setCopayKind(kind);
    setCopay(centsToInput(found.amountCents));
  }

  function check() {
    startChecking(async () => {
      setErrors({});
      try {
        const result = await runSandboxCheckAction(id);
        if (!result.ok) return setErrors(result.errors);
        setAnswer(result.data);
        if (result.data.coverageStatus === "ACTIVE") chooseCopay(result.data.suggestedCopay, result.data);
      } catch {
        setErrors({ form: UNREACHABLE });
      }
    });
  }

  function submit(formData: FormData) {
    formData.set("traceNumber", tab === "sandbox" && answer ? answer.traceNumber : "");
    startSaving(async () => {
      try {
        const result = await saveEligibilityAction(query, id, updatedAt, formData);
        if (result.ok) onSaved(result.data, result.notice);
        else setErrors(result.errors);
      } catch {
        setErrors({ form: UNREACHABLE });
      }
    });
  }

  if (!info) {
    return errors.form ? (
      <Notice tone="error">{errors.form}</Notice>
    ) : (
      <p className="text-sm text-slate-500">Loading insurance…</p>
    );
  }

  const canApply = tab === "manual" || answer?.coverageStatus === "ACTIVE";
  const linkDue = isTelehealth && parseCents(copay) !== 0;
  const submitLabel = isTelehealth
    ? linkDue
      ? "Send Payment Link"
      : "Confirm Visit"
    : tab === "sandbox"
      ? "Apply & Mark Verified"
      : "Save Verification";
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy) submit(new FormData(event.currentTarget));
      }}
      className="space-y-4"
    >
      {eligibility && eligibilityStatus && (
        <p className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
          <span className="font-semibold text-slate-900">Now: {ELIGIBILITY_LABELS[eligibilityStatus]}</span>
          {saved !== null && `, ${formatCents(saved)} expected`}. Checked by {eligibility.checkedBy},{" "}
          {formatDateTime(eligibility.checkedAt, timeZone)}
          {eligibility.sandboxTrace && ` (simulated, ${eligibility.sandboxTrace})`}.
        </p>
      )}
      <Policies policies={info.policies} />
      {info.canUseSandbox && (
        <div role="group" aria-label="How to verify" className="flex gap-1 border-b border-slate-200">
          {(
            [
              ["sandbox", "Clearinghouse Check"],
              ["manual", "Manual Verification"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={tab === value}
              disabled={busy}
              onClick={() => {
                setTab(value);
                setErrors({});
              }}
              className={`-mb-px border-b-2 px-3 py-1.5 text-sm font-medium ${
                tab === value ? "border-teal-700 text-teal-800" : "border-transparent text-slate-600 hover:text-slate-900"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {errors.form && <Notice tone="error">{errors.form}</Notice>}

      {tab === "sandbox" ? (
        <>
          <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            <span className="font-semibold">Sandbox: simulated answers.</span> No payer or clearinghouse is contacted. Don&apos;t
            rely on it for real coverage.
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={check}
            className="w-full rounded-md border border-teal-700 px-4 py-2 text-sm font-medium text-teal-800 hover:bg-teal-50 disabled:opacity-60"
          >
            {checking ? "Checking…" : `${answer ? "Run Again" : "Run Real-Time Clearinghouse Check"} (EDI 270/271 Sandbox)`}
          </button>
          {answer && (
            <Answer answer={answer} copayKind={copayKind} onChoose={(kind) => chooseCopay(kind, answer)} />
          )}
        </>
      ) : (
        <EligibilityChoice error={errors.eligibility} defaultValue={eligibilityStatus ?? undefined} />
      )}

      {canApply && (
        <>
          <Field
            name="copay"
            label={isTelehealth ? "Due before the visit ($)" : "Expected copay ($)"}
            error={errors.copay}
            hint="Enter 0 if nothing is due."
          >
            <input
              id="eligibility-copay"
              name="copay"
              value={copay}
              onChange={(event) => setCopay(event.target.value)}
              inputMode="decimal"
              autoComplete="off"
              placeholder="30.00"
              aria-invalid={errors.copay ? true : undefined}
              className={INPUT_CLASS}
            />
          </Field>
          <Field name="notes" label="Portal or phone reference notes (optional)" error={errors.notes}>
            <textarea
              id="eligibility-notes"
              name="notes"
              rows={2}
              maxLength={500}
              defaultValue={info.notes ?? ""}
              aria-invalid={errors.notes ? true : undefined}
              className={INPUT_CLASS}
            />
          </Field>
          {linkDue && (
            <p className="text-xs text-slate-600">
              This makes a payment link for you to copy and send. The app doesn&apos;t email or text it.
            </p>
          )}
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={busy}
              className="rounded-md bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-60"
            >
              {saving ? "Saving…" : submitLabel}
            </button>
          </div>
        </>
      )}
    </form>
  );
}

export function Policies({ policies }: { policies: PolicyInfo[] }) {
  return (
    <div>
      <p className="text-xs font-medium text-slate-700">Insurance on file</p>
      {policies.length === 0 ? (
        <p className="mt-1 text-sm text-slate-900">No active insurance.</p>
      ) : (
        <ul className="mt-1 space-y-1 text-sm">
          {policies.map((policy) => (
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
    </div>
  );
}

function Answer({
  answer,
  copayKind,
  onChoose,
}: {
  answer: EligibilityResponse;
  copayKind: CopayKind | null;
  onChoose: (kind: CopayKind) => void;
}) {
  const active = answer.coverageStatus === "ACTIVE";
  const facts: [string, string][] = [
    ["Date of service", formatIsoDate(answer.serviceDate)],
    ["Network", "In-Network"],
    ["Deductible", `${formatCents(answer.deductibleCents)} a year, ${formatCents(answer.deductibleMetCents)} met`],
    ["Coinsurance", `${answer.coinsurancePercent}%`],
  ];
  return (
    <section aria-label="EDI 271 response" className="rounded-md border border-slate-300 text-sm">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2">
        <span className="text-xs font-semibold text-slate-700">EDI 271 response · simulated</span>
        <Badge className={active ? TONES.emerald : TONES.redSolid}>
          <span className="font-semibold">{active ? "Active Coverage" : "Inactive / Termed"}</span>
        </Badge>
      </header>
      <div className="space-y-3 px-3 py-3">
        <p className="font-medium text-slate-900">
          {answer.planName ?? answer.payerName}
          {answer.planName && <span className="block text-xs font-normal text-slate-600">{answer.payerName}</span>}
        </p>
        {active ? (
          <>
            <fieldset>
              <legend className="text-xs text-slate-600">Copay for this visit</legend>
              <div className="mt-1 flex flex-wrap gap-x-5 gap-y-1">
                {answer.copays.map(({ kind, amountCents }) => (
                  <label key={kind} className="flex items-center gap-1.5 text-slate-900">
                    <input
                      type="radio"
                      name="copayKind"
                      checked={copayKind === kind}
                      onChange={() => onChoose(kind)}
                      className="size-4 accent-teal-700"
                    />
                    {COPAY_LABELS[kind]} <span className="font-semibold">{formatCents(amountCents)}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
              {facts.map(([label, value]) => (
                <div key={label} className="contents">
                  <dt className="text-xs leading-5 text-slate-600">{label}</dt>
                  <dd className="text-slate-900">{value}</dd>
                </div>
              ))}
            </dl>
          </>
        ) : (
          <p className="text-red-800">
            {answer.terminationDate && answer.terminationDate < answer.serviceDate
              ? `Coverage ended on ${formatIsoDate(answer.terminationDate)}, before the visit.`
              : `Coverage starts on ${formatIsoDate(answer.effectiveDate ?? answer.serviceDate)}, after the visit.`}{" "}
            It can&apos;t be marked verified. Update the policy in the patient&apos;s chart, or use Manual Verification.
          </p>
        )}
        <p className="text-xs text-slate-600">
          Trace <span className="font-mono text-slate-900">{answer.traceNumber}</span>
        </p>
      </div>
    </section>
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
      <label htmlFor={`eligibility-${name}`} className="text-xs font-medium text-slate-700">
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
