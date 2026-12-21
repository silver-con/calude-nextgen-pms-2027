"use client";

import { useLayoutEffect, useState } from "react";
import { type ClaimDetail, formatCents, type LedgerEntry, SOURCE_LABELS, TRANSACTION_TYPE_LABELS } from "@/src/lib/billing-format";
import { formatDateTime, formatIsoDate } from "@/src/lib/clinical-format";
import { Badge, ClinicalCard, EmptyState, SmallButton } from "../clinical/ui";
import { ConfirmDialog } from "./confirm-dialog";
import { TransactionForm } from "./transaction-form";

/** What the entry does to the balance: payments lower it, refunds and reversals raise it. */
const effect = ({ type, amountCents, isReversal }: LedgerEntry) =>
  amountCents * (type === "REFUND" ? 1 : -1) * (isReversal ? -1 : 1);

export function Ledger({
  claim,
  canManage,
  disabled,
  today,
  onSaved,
  onReverse,
}: {
  claim: ClaimDetail;
  canManage: boolean;
  disabled: boolean;
  today: string;
  onSaved: (claim: ClaimDetail, notice?: string) => void;
  onReverse: (transactionId: string, reason: string) => void;
}) {
  const [posting, setPosting] = useState(false);
  const [reversing, setReversing] = useState<LedgerEntry | null>(null);
  useLayoutEffect(() => () => setReversing(null), []);
  const canPost = canManage && claim.status !== "VOID";

  return (
    <ClinicalCard
      title="Payments and adjustments"
      subtitle="Entries can't be edited or deleted. A mistake is cancelled with a reversal."
      action={
        canPost &&
        !posting && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => setPosting(true)}
            className="rounded-md bg-teal-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-60"
          >
            Post Payment / Adjustment
          </button>
        )
      }
    >
      {posting && canPost && (
        <TransactionForm
          claim={claim}
          today={today}
          onCancel={() => setPosting(false)}
          onSaved={(saved, notice) => {
            setPosting(false);
            onSaved(saved, notice);
          }}
        />
      )}
      {claim.transactions.length === 0 ? (
        <EmptyState>Nothing posted yet.</EmptyState>
      ) : (
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-xl text-left text-sm">
            <thead className="border-b border-slate-200 text-xs text-slate-500">
              <tr>
                <th className="py-2 pr-3 font-medium">Date</th>
                <th className="px-3 py-2 font-medium">Type</th>
                <th className="px-3 py-2 font-medium">Source</th>
                <th className="px-3 py-2 font-medium">Reference and notes</th>
                <th className="px-3 py-2 font-medium">Posted</th>
                <th className="px-3 py-2 text-right font-medium">Balance change</th>
                {canPost && (
                  <th className="py-2 pl-3">
                    <span className="sr-only">Reverse</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {claim.transactions.map((entry) => (
                <tr key={entry.id} className="align-top">
                  <td className="py-2.5 pr-3 whitespace-nowrap tabular-nums">{formatIsoDate(entry.transactionDate)}</td>
                  <td className="px-3 py-2.5">
                    {TRANSACTION_TYPE_LABELS[entry.type]}
                    {entry.isReversal && <Badge className="ml-1.5 bg-slate-200 text-slate-700">Reversal</Badge>}
                    {entry.isReversed && <Badge className="ml-1.5 bg-slate-100 text-slate-600">Reversed</Badge>}
                  </td>
                  <td className="px-3 py-2.5">{SOURCE_LABELS[entry.source]}</td>
                  <td className="px-3 py-2.5">
                    {entry.referenceNumber && <span className="block font-mono text-xs">{entry.referenceNumber}</span>}
                    {entry.notes && <span className="block text-xs text-slate-600">{entry.notes}</span>}
                    {!entry.referenceNumber && !entry.notes && <span className="text-slate-400">—</span>}
                  </td>
                  <td className="px-3 py-2.5 text-xs text-slate-600">
                    {entry.recordedBy}
                    <span className="block">{formatDateTime(entry.createdAt, claim.timeZone)}</span>
                  </td>
                  <td
                    className={`px-3 py-2.5 text-right font-medium whitespace-nowrap tabular-nums ${entry.isReversed ? "text-slate-500 line-through" : ""}`}
                  >
                    {formatCents(effect(entry))}
                  </td>
                  {canPost && (
                    <td className="py-2.5 pl-3 text-right">
                      {!entry.isReversal && !entry.isReversed && (
                        <SmallButton tone="danger" disabled={disabled} onClick={() => setReversing(entry)}>
                          Reverse
                          <span className="sr-only">
                            {" "}
                            {TRANSACTION_TYPE_LABELS[entry.type]} of {formatCents(entry.amountCents)}
                          </span>
                        </SmallButton>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {reversing && (
        <ConfirmDialog
          title="Reverse this entry?"
          reasonLabel="Reason"
          confirmLabel="Reverse entry"
          onConfirm={(reason) => {
            onReverse(reversing.id, reason);
            setReversing(null);
          }}
          onClose={() => setReversing(null)}
        >
          This adds an opposite entry for the {TRANSACTION_TYPE_LABELS[reversing.type].toLowerCase()} of{" "}
          {formatCents(reversing.amountCents)}. Use it only for an entry made in error. For money actually returned, post a
          refund.
        </ConfirmDialog>
      )}
    </ClinicalCard>
  );
}
