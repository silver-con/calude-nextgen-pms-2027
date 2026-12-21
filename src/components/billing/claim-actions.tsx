"use client";

import { useLayoutEffect, useState } from "react";
import { canTakeAction, CLAIM_ACTIONS, type ClaimAction, type ClaimDetail, isLedgerClear } from "@/src/lib/billing-format";
import { ConfirmDialog } from "./confirm-dialog";

const LABELS: Record<ClaimAction, string> = {
  ready: "Mark Ready to Submit",
  draft: "Back to Draft",
  submit: "Submit Claim",
  accept: "Record Acceptance",
  deny: "Record Denial",
  "bill-patient": "Bill Patient",
  void: "Void Claim",
};
const PRIMARY: ClaimAction[] = ["ready", "submit", "accept", "bill-patient"];
const DANGER: ClaimAction[] = ["deny", "void"];

/** The workflow buttons that apply to the claim's current status. */
export function ClaimActions({
  claim,
  disabled,
  onAction,
}: {
  claim: ClaimDetail;
  disabled: boolean;
  onAction: (action: ClaimAction, reason?: string) => void;
}) {
  const [confirming, setConfirming] = useState<"deny" | "void" | null>(null);
  useLayoutEffect(() => () => setConfirming(null), []);
  const actions = CLAIM_ACTIONS.filter((action) => canTakeAction(claim, action));

  function confirm(action: ClaimAction, reason?: string) {
    setConfirming(null);
    onAction(action, reason);
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {actions.map((action) => (
        <button
          key={action}
          type="button"
          disabled={disabled}
          onClick={() => (action === "deny" || action === "void" ? setConfirming(action) : onAction(action))}
          className={`rounded-md border px-3 py-1.5 text-sm font-medium disabled:opacity-50 ${
            PRIMARY.includes(action)
              ? "border-teal-700 bg-teal-700 text-white hover:bg-teal-800"
              : DANGER.includes(action)
                ? "border-red-200 bg-white text-red-700 hover:bg-red-50"
                : "border-slate-300 bg-white text-slate-800 hover:bg-slate-50"
          }`}
        >
          {action === "submit" && claim.status === "DENIED" ? "Resubmit Claim" : LABELS[action]}
        </button>
      ))}
      {claim.status !== "VOID" && !isLedgerClear(claim) && (
        <p className="text-xs text-slate-600">To void this claim, first reverse or refund its ledger entries.</p>
      )}
      {confirming === "deny" && (
        <ConfirmDialog
          title="Record a denial?"
          reasonLabel="Denial reason"
          confirmLabel="Record denial"
          onConfirm={(reason) => confirm("deny", reason)}
          onClose={() => setConfirming(null)}
        >
          Enter the reason the payer gave for {claim.claimNumber}.
        </ConfirmDialog>
      )}
      {confirming === "void" && (
        <ConfirmDialog
          title={`Void ${claim.claimNumber}?`}
          confirmLabel="Void claim"
          onConfirm={() => confirm("void")}
          onClose={() => setConfirming(null)}
        >
          This can&apos;t be undone. The visit goes back to Signed Visits Ready to Bill, where a new claim can be created.
        </ConfirmDialog>
      )}
    </div>
  );
}
