"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useTransition } from "react";
import {
  changeClaimStatusAction,
  reverseTransactionAction,
  saveClaimDraftAction,
} from "@/app/(app)/billing/actions";
import { type BillingAccess, type ClaimDetail, PLACE_OF_SERVICE_LABELS } from "@/src/lib/billing-format";
import type { ActionResult, ClinicalErrors } from "@/src/lib/clinical-format";
import { ClinicalCard, Notice } from "../clinical/ui";
import { INPUT_CLASS } from "../form-fields";
import { ClaimActions } from "./claim-actions";
import { ClaimDiagnosisEditor, ClaimDiagnosisList } from "./claim-diagnoses";
import { type ClaimDraft, type DiagnosisRow, toClaimDraft, toDraftPayload } from "./claim-draft-state";
import { ClaimHeader } from "./claim-header";
import { ClaimLineEditor, ClaimLineTable } from "./claim-lines";
import { ClaimStatusPill } from "./claim-status-pill";
import { Ledger } from "./ledger";

type Message = { tone: "error" | "info"; text: string } | null;

/**
 * One claim. Saves return the fresh claim, so nothing here reloads the page (a
 * reload would record a second VIEW in the audit log).
 */
export function ClaimWorkspace({ initial, access, today }: { initial: ClaimDetail; access: BillingAccess; today: string }) {
  const [claim, setClaim] = useState(initial);
  const [draft, setDraft] = useState(() => toClaimDraft(initial));
  const [errors, setErrors] = useState<ClinicalErrors>({});
  const [message, setMessage] = useState<Message>(null);
  const [pending, startTransition] = useTransition();

  const isEditable = access.canManage && claim.status === "DRAFT";
  const saved = useMemo(() => JSON.stringify(toDraftPayload(toClaimDraft(claim))), [claim]);
  const dirty = isEditable && JSON.stringify(toDraftPayload(draft)) !== saved;
  useLeaveWarning(dirty);

  function set(patch: Partial<ClaimDraft>) {
    setDraft((current) => ({ ...current, ...patch }));
    // Row errors are keyed by position, so they stop matching once rows move.
    const keys = (rows: { key: string }[]) => rows.map(({ key }) => key).join();
    const moved = (["diagnoses", "lines"] as const).filter((list) => patch[list] && keys(patch[list]) !== keys(draft[list]));
    if (moved.length > 0) {
      setErrors((current) =>
        Object.fromEntries(Object.entries(current).filter(([name]) => !moved.some((list) => name.startsWith(`${list}.`)))),
      );
    }
    if (message?.tone === "info") setMessage(null);
  }

  function setDiagnoses(diagnoses: DiagnosisRow[]) {
    // A removed diagnosis is also removed from every line's pointers.
    const keys = new Set(diagnoses.map(({ key }) => key));
    set({ diagnoses, lines: draft.lines.map((row) => ({ ...row, pointers: row.pointers.filter((key) => keys.has(key)) })) });
  }

  /** `keepDraft` leaves unsaved edits alone, for saves that don't touch the codes. */
  function onSaved(next: ClaimDetail, notice?: string, keepDraft = false) {
    setClaim(next);
    if (!keepDraft) {
      setDraft(toClaimDraft(next));
      setErrors({});
    }
    setMessage(notice ? { tone: "info", text: notice } : null);
  }

  function run(change: () => Promise<ActionResult<ClaimDetail>>, keepDraft = false) {
    startTransition(async () => {
      let result: ActionResult<ClaimDetail>;
      try {
        result = await change();
      } catch {
        result = { ok: false, errors: { form: "Couldn't reach the server. Check your connection and try again." } };
      }
      if (result.ok) onSaved(result.data, result.notice, keepDraft);
      else {
        setErrors(result.errors);
        setMessage({ tone: "error", text: result.errors.form ?? "Couldn't save the change." });
      }
    });
  }

  return (
    <div className="mt-2 space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="font-mono text-xl font-semibold">{claim.claimNumber}</h1>
          <ClaimStatusPill status={claim.status} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {dirty ? (
            <button
              type="button"
              disabled
              title="Save the draft first, so the printout matches it."
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-800 opacity-50"
            >
              Print Superbill / Receipt
            </button>
          ) : (
            // No prefetch: opening the receipt is an audited EXPORT.
            <Link
              href={`/billing/${claim.id}/print`}
              prefetch={false}
              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-50"
            >
              Print Superbill / Receipt
            </Link>
          )}
          {access.canManage ? (
            <ClaimActions
              claim={claim}
              disabled={pending || dirty}
              onAction={(action, reason) => run(() => changeClaimStatusAction(claim.id, claim.updatedAt, action, reason))}
            />
          ) : (
            <span className="rounded bg-slate-200 px-2 py-0.5 text-xs font-medium text-slate-700">View only</span>
          )}
        </div>
      </header>
      {message && !isEditable && <Notice tone={message.tone}>{message.text}</Notice>}

      <ClaimHeader
        claim={claim}
        canOpenChart={access.canOpenChart}
        placeOfService={
          isEditable ? (
            <>
              <select
                aria-label="Place of service"
                value={draft.placeOfServiceCode}
                disabled={pending}
                onChange={(event) => set({ placeOfServiceCode: event.target.value })}
                aria-invalid={errors.placeOfServiceCode ? true : undefined}
                className={`${INPUT_CLASS} font-normal`}
              >
                {!Object.hasOwn(PLACE_OF_SERVICE_LABELS, draft.placeOfServiceCode) && (
                  <option value={draft.placeOfServiceCode}>{draft.placeOfServiceCode}</option>
                )}
                {["11", "10", "02"].map((code) => (
                  <option key={code} value={code}>
                    {PLACE_OF_SERVICE_LABELS[code]}
                  </option>
                ))}
              </select>
              {errors.placeOfServiceCode && (
                <span className="mt-1 block text-xs font-normal text-red-700">{errors.placeOfServiceCode}</span>
              )}
            </>
          ) : undefined
        }
      />

      {isEditable ? (
        <>
          <fieldset disabled={pending} className="min-w-0 space-y-5">
            <legend className="sr-only">Draft claim</legend>
            <ClaimDiagnosisEditor rows={draft.diagnoses} errors={errors} onChange={setDiagnoses} />
            <ClaimLineEditor
              rows={draft.lines}
              diagnoses={draft.diagnoses}
              errors={errors}
              onChange={(lines) => set({ lines })}
            />
            <ClinicalCard title="Claim notes" subtitle="For billing staff. Not part of the medical record.">
              <textarea
                aria-label="Claim notes"
                rows={2}
                maxLength={2000}
                value={draft.notes}
                onChange={(event) => set({ notes: event.target.value })}
                className={INPUT_CLASS}
              />
              {errors.notes && <p className="mt-1 text-xs text-red-700">{errors.notes}</p>}
            </ClinicalCard>
          </fieldset>
          <div className="sticky bottom-0 z-10 rounded-t-lg border border-slate-200 bg-white px-5 py-3 shadow-[0_-4px_12px_rgb(15_23_42/0.06)]">
            {message && <Notice tone={message.tone}>{message.text}</Notice>}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p role="status" className={`text-sm ${dirty ? "font-medium text-amber-800" : "text-slate-500"}`}>
                {pending ? "Saving…" : dirty ? "Unsaved changes. Save before moving the claim on." : "All changes saved"}
              </p>
              <button
                type="button"
                disabled={pending || !dirty}
                onClick={() => run(() => saveClaimDraftAction(claim.id, claim.updatedAt, toDraftPayload(draft)))}
                className="rounded-md bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50"
              >
                Save Draft
              </button>
            </div>
          </div>
        </>
      ) : (
        <>
          <ClaimDiagnosisList rows={claim.diagnoses} />
          <ClaimLineTable rows={claim.lines} />
          {claim.notes && (
            <ClinicalCard title="Claim notes">
              <p className="text-sm whitespace-pre-wrap">{claim.notes}</p>
            </ClinicalCard>
          )}
        </>
      )}

      <Ledger
        claim={claim}
        canManage={access.canManage}
        disabled={pending}
        today={today}
        onSaved={(next, notice) => onSaved(next, notice, true)}
        onReverse={(transactionId, reason) =>
          run(() => reverseTransactionAction(claim.id, claim.updatedAt, transactionId, reason), true)
        }
      />
    </div>
  );
}

/** Asks before a link or tab close would drop unsaved edits. */
function useLeaveWarning(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const beforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!link || link.getAttribute("target") === "_blank") return;
      if (!window.confirm("This claim has unsaved changes. Leave without saving?")) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", beforeUnload);
    // Capture runs before the link's own handler.
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [active]);
}
