"use client";

import { useState, useSyncExternalStore } from "react";
import { type AppointmentItem, formatTime, type ScheduleAccess } from "@/src/lib/appointment-format";
import { formatCents, formatVisitDate } from "@/src/lib/billing-format";
import { SmallButton } from "../clinical/ui";

const noChanges = () => () => {};

/** The unpaid payment link on a telehealth visit. */
export function PaymentLinkPanel({
  appointment,
  access,
  busy,
  onWithdraw,
  onSimulate,
}: {
  appointment: AppointmentItem;
  access: ScheduleAccess;
  busy: boolean;
  onWithdraw: () => void;
  onSimulate: () => void;
}) {
  const [copy, setCopy] = useState<"copied" | "failed" | null>(null);
  // Empty while rendering on the server, which doesn't know the browser's address.
  const origin = useSyncExternalStore(noChanges, () => window.location.origin, () => "");
  const { paymentLink: link, timeZone } = appointment;
  if (!link) return null;
  const { path, amountCents, expiresAt, isExpired } = link;
  const url = path && `${origin}${path}`;

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url ?? "");
      setCopy("copied");
    } catch {
      setCopy("failed");
    }
  }

  return (
    <div className="mt-3 rounded-md border border-orange-200 bg-orange-50/60 p-3">
      <p className="text-sm text-slate-900">
        <span className="font-semibold">{formatCents(amountCents)} due</span>
        {expiresAt && (
          <span className={isExpired ? "text-red-700" : "text-slate-600"}>
            {" "}
            · link {isExpired ? "expired" : "expires"} {formatVisitDate(expiresAt, timeZone)},{" "}
            {formatTime(expiresAt, timeZone)}
          </span>
        )}
      </p>
      {url && (
        <p className="mt-1 font-mono text-xs break-all text-slate-700">{url}</p>
      )}
      {access.canShareLinks && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {path && !isExpired && (
            <button
              type="button"
              onClick={copyLink}
              className="rounded bg-teal-700 px-3 py-1 text-xs font-semibold text-white hover:bg-teal-800"
            >
              Copy Payment Link
            </button>
          )}
          <SmallButton tone="danger" disabled={busy} onClick={onWithdraw}>
            Withdraw Link
          </SmallButton>
          <span role="status" className="text-xs text-slate-700">
            {copy === "copied" && "Link copied."}
            {copy === "failed" && "Couldn't copy. Select the link above and copy it."}
          </span>
        </div>
      )}
      <p className="mt-2 text-xs text-slate-600">
        No payment provider is connected yet, so don&apos;t send this link to a patient.
      </p>
      {access.canSimulatePayment && (
        <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-orange-200 pt-2">
          <span className="text-xs font-semibold text-purple-900">Dev only</span>
          <button
            type="button"
            disabled={busy}
            onClick={onSimulate}
            className="rounded border border-purple-300 bg-purple-50 px-2 py-0.5 text-xs font-medium text-purple-900 hover:bg-purple-100 disabled:opacity-50"
          >
            Simulate Patient Payment Webhook
          </button>
        </div>
      )}
    </div>
  );
}
