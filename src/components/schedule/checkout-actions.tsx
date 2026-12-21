import Link from "next/link";
import type { AppointmentItem, ScheduleAccess } from "@/src/lib/appointment-format";

const BUTTON =
  "rounded border border-teal-700 px-3 py-1 text-xs font-semibold text-teal-800 hover:bg-teal-50 disabled:opacity-50";

/** What the patient leaves with. Links are never prefetched: opening a handout is an audited EXPORT. */
export function CheckoutActions({
  appointment: { summaryHref, receiptHref, isNoteSigned },
  access,
  busy,
  onFollowUp,
}: {
  appointment: AppointmentItem;
  access: ScheduleAccess;
  busy: boolean;
  onFollowUp: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {summaryHref ? (
        <Link href={summaryHref} prefetch={false} className={BUTTON}>
          Print Visit Summary
        </Link>
      ) : (
        access.canPrintSummary && !isNoteSigned && <span className="text-xs text-slate-600">No signed note to print yet</span>
      )}
      {receiptHref ? (
        <Link href={receiptHref} prefetch={false} className={BUTTON}>
          Print Superbill / Receipt
        </Link>
      ) : (
        access.canViewBilling &&
        isNoteSigned && (
          <Link href="/billing" prefetch={false} className={BUTTON}>
            Generate Superbill
          </Link>
        )
      )}
      {access.canManage && (
        <button type="button" disabled={busy} onClick={onFollowUp} className={BUTTON}>
          Book Follow-Up
        </button>
      )}
    </div>
  );
}
