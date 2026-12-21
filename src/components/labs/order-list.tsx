"use client";

import { formatDateTime } from "@/src/lib/clinical-format";
import type { LabOrderItem } from "@/src/lib/lab-format";
import { EmptyState } from "../clinical/ui";
import { AbnormalBadge, LabStatusBadge, PriorityBadge } from "./lab-badges";

/** The patient's orders, newest first. The open one shows its details below its row. */
export function OrderList({
  orders,
  openId,
  timeZone,
  onToggle,
  children,
}: {
  orders: LabOrderItem[];
  openId: string | null;
  timeZone: string;
  onToggle: (id: string) => void;
  /** The open order's details. */
  children: React.ReactNode;
}) {
  if (orders.length === 0) return <EmptyState>No lab orders recorded.</EmptyState>;
  return (
    <ol className="divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200 bg-white">
      {orders.map((order) => {
        const isOpen = order.id === openId;
        return (
          <li key={order.id}>
            <button
              type="button"
              aria-expanded={isOpen}
              aria-controls={isOpen ? `order-${order.id}` : undefined}
              onClick={() => onToggle(order.id)}
              className={`block w-full px-5 py-4 text-left hover:bg-slate-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-teal-700 ${isOpen ? "bg-slate-50" : ""}`}
            >
              <span className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm text-slate-600">
                  <span aria-hidden className={`mr-2 inline-block text-xs transition ${isOpen ? "rotate-90" : ""}`}>
                    ▸
                  </span>
                  <span className="font-mono font-semibold text-slate-900">{order.orderNumber}</span>
                  <span className="ml-3">{formatDateTime(order.orderedAt ?? order.createdAt, timeZone).split(",")[0]}</span>
                  <span className="ml-3">{order.performingLabName}</span>
                </span>
                <span className="flex flex-wrap items-center gap-1.5">
                  <AbnormalBadge order={order} />
                  <PriorityBadge priority={order.priority} />
                  <LabStatusBadge status={order.status} />
                </span>
              </span>
              <span className="mt-1 block pl-5 text-sm text-slate-900">
                {order.tests.map(({ testName }) => testName).join(", ")}
              </span>
            </button>
            {isOpen && (
              <div id={`order-${order.id}`} className="border-t border-slate-200 px-5 py-4">
                {children}
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
