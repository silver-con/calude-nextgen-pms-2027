"use client";

import { useState } from "react";
import { localDateTimeIn } from "@/src/lib/clinical-input";
import type { LabOrderItem, OrderFormOptions } from "@/src/lib/lab-format";
import { Notice } from "../clinical/ui";
import { OrderDetail } from "./order-detail";
import { OrderForm } from "./order-form";
import { OrderList } from "./order-list";
import { LEAVE_MESSAGE, type OnSaved, useLeaveWarning } from "./use-lab-save";

const NEW_ORDER = "new";

/**
 * All of a patient's lab orders. Saves return the fresh order, so nothing here
 * reloads the page (a reload would record a second VIEW in the audit log).
 */
export function LabsWorkspace({
  patientId,
  initial,
  canEdit,
  canSign,
  options,
  timeZone,
}: {
  patientId: string;
  initial: LabOrderItem[];
  canEdit: boolean;
  canSign: boolean;
  /** Null for people who can't write orders. */
  options: OrderFormOptions | null;
  timeZone: string;
}) {
  const [orders, setOrders] = useState(initial);
  const [openId, setOpenId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  useLeaveWarning(dirty);

  function show(id: string | null) {
    if (dirty && !window.confirm(LEAVE_MESSAGE)) return;
    setDirty(false);
    setNotice(null);
    setOpenId(id);
  }

  const onSaved: OnSaved = (saved, text) => {
    setOrders((current) =>
      current.some(({ id }) => id === saved.id)
        ? current.map((order) => (order.id === saved.id ? saved : order))
        : [saved, ...current],
    );
    setOpenId(saved.id);
    setDirty(false);
    setNotice(text ?? null);
  };

  const open = orders.find(({ id }) => id === openId);
  const visitCodes = options?.visits.find(({ id }) => id === open?.encounter?.id)?.diagnoses ?? [];
  const formProps = options && { patientId, options, timeZone, onSaved, onDirtyChange: setDirty, onDiscard: () => show(null) };

  return (
    <section aria-label="Lab orders" className="mt-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-5 py-3.5">
        <div>
          <h2 className="font-semibold text-slate-900">Lab orders ({orders.length})</h2>
          <p className="text-xs text-slate-500">Orders, results and provider review, newest first</p>
        </div>
        {canEdit && openId !== NEW_ORDER && (
          <button
            type="button"
            onClick={() => show(NEW_ORDER)}
            className="rounded-md bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800"
          >
            + New Lab Order
          </button>
        )}
      </div>

      {openId === NEW_ORDER && formProps && (
        <section aria-label="New lab order" className="mb-4 rounded-lg border border-teal-200 bg-white px-5 py-4">
          <h2 className="mb-3 font-semibold text-slate-900">New lab order</h2>
          <OrderForm {...formProps} order={null} />
        </section>
      )}

      <OrderList orders={orders} openId={openId} timeZone={timeZone} onToggle={(id) => show(id === openId ? null : id)}>
        {open && (
          <>
            {notice && <Notice tone="info">{notice}</Notice>}
            {open.status === "DRAFT" && formProps ? (
              // A new key after each save, so the form starts from what was stored.
              <OrderForm key={`${open.id}-${open.updatedAt}`} {...formProps} order={open} />
            ) : (
              <OrderDetail
                key={open.id}
                patientId={patientId}
                order={open}
                canEdit={canEdit}
                canSign={canSign}
                suggestions={[
                  ...visitCodes,
                  ...(options?.problems ?? []).filter((problem) => !visitCodes.some((code) => code.icd10Code === problem.icd10Code)),
                ]}
                timeZone={timeZone}
                nowLocal={() => localDateTimeIn(timeZone)}
                onSaved={onSaved}
                onDirtyChange={setDirty}
              />
            )}
          </>
        )}
      </OrderList>
    </section>
  );
}
