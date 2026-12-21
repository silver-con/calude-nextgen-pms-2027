"use client";

import { formatDateTime } from "@/src/lib/clinical-format";
import { DEA_LABELS, isControlled, RX_STATUS_CLASS, RX_STATUS_LABELS, type RxItem } from "@/src/lib/rx-format";
import { Badge, EmptyState } from "../clinical/ui";

export const refillsText = (refills: number) => `${refills} refill${refills === 1 ? "" : "s"}`;

/** The patient's prescriptions, newest first. The open one shows its details below its row. */
export function RxList({
  prescriptions,
  openId,
  timeZone,
  onToggle,
  children,
}: {
  prescriptions: RxItem[];
  openId: string | null;
  timeZone: string;
  onToggle: (id: string) => void;
  /** The open prescription's details. */
  children: React.ReactNode;
}) {
  if (prescriptions.length === 0) return <EmptyState>No prescriptions recorded.</EmptyState>;
  return (
    <ol className="divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200 bg-white">
      {prescriptions.map((rx) => {
        const isOpen = rx.id === openId;
        return (
          <li key={rx.id}>
            <button
              type="button"
              aria-expanded={isOpen}
              aria-controls={isOpen ? `rx-${rx.id}` : undefined}
              onClick={() => onToggle(rx.id)}
              className={`block w-full px-5 py-4 text-left hover:bg-slate-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-teal-700 ${isOpen ? "bg-slate-50" : ""}`}
            >
              <span className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm text-slate-600">
                  <span aria-hidden className={`mr-2 inline-block text-xs transition ${isOpen ? "rotate-90" : ""}`}>
                    ▸
                  </span>
                  <span className="font-mono font-semibold text-slate-900">{rx.rxNumber}</span>
                  <span className="ml-3">{formatDateTime(rx.signedAt ?? rx.createdAt, timeZone).split(",")[0]}</span>
                  <span className="ml-3">{rx.prescriber.name}</span>
                </span>
                <span className="flex flex-wrap items-center gap-1.5">
                  {isControlled(rx.deaSchedule) && (
                    <Badge className="bg-purple-100 text-purple-900">{DEA_LABELS[rx.deaSchedule]}</Badge>
                  )}
                  <Badge className={RX_STATUS_CLASS[rx.status]}>{RX_STATUS_LABELS[rx.status]}</Badge>
                </span>
              </span>
              <span className="mt-1.5 grid gap-x-6 gap-y-1 pl-5 text-sm sm:grid-cols-[2fr_1fr_1fr]">
                <span>
                  <span className="font-semibold text-slate-900">{rx.medicationName}</span>
                  <span className="ml-2 text-slate-500">{rx.strength}</span>
                  <span className="block text-slate-700">{rx.sig}</span>
                </span>
                <span className="text-slate-700">
                  {rx.quantity} {rx.quantityUnit}
                  <span className="block text-slate-500">{refillsText(rx.refills)}</span>
                </span>
                <span className="text-slate-700">
                  {rx.pharmacyName ?? "No pharmacy"}
                  {rx.pharmacyNcpdpId && <span className="block text-slate-500">NCPDP {rx.pharmacyNcpdpId}</span>}
                </span>
              </span>
            </button>
            {isOpen && (
              <div id={`rx-${rx.id}`} className="border-t border-slate-200 px-5 py-4">
                {children}
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
