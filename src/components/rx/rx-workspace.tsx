"use client";

import { useLayoutEffect, useState } from "react";
import { isLive, type RxFormOptions, type RxItem, type RxSafety, type RxSaved } from "@/src/lib/rx-format";
import { Notice } from "../clinical/ui";
import { useLeaveWarning } from "../labs/use-lab-save";
import { RxDetail } from "./rx-detail";
import { RxForm } from "./rx-form";
import { RxList } from "./rx-list";
import { SignRxDialog } from "./sign-rx-dialog";
import { LEAVE_RX_MESSAGE, type OnRxSaved } from "./use-rx-save";

const NEW_RX = "new";

/**
 * All of a patient's prescriptions. Saves return the fresh prescription, so
 * nothing here reloads the page (a reload would record a second VIEW).
 */
export function RxWorkspace({
  patientId,
  userId,
  initial,
  initialSafety,
  canEdit,
  canSign,
  options,
  timeZone,
}: {
  patientId: string;
  userId: string;
  initial: RxItem[];
  initialSafety: RxSafety;
  canEdit: boolean;
  canSign: boolean;
  /** Null for people who can't write prescriptions. */
  options: RxFormOptions | null;
  timeZone: string;
}) {
  const [prescriptions, setPrescriptions] = useState(initial);
  const [safety, setSafety] = useState(initialSafety);
  const [openId, setOpenId] = useState<string | null>(null);
  const [signing, setSigning] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  useLeaveWarning(dirty, LEAVE_RX_MESSAGE);
  // The page can be hidden and kept, so the modal must not come back with it.
  useLayoutEffect(() => () => setSigning(false), []);

  function show(id: string | null) {
    if (dirty && !window.confirm(LEAVE_RX_MESSAGE)) return;
    setDirty(false);
    setNotice(null);
    setOpenId(id);
  }

  function store({ prescription, safety: fresh }: RxSaved) {
    setPrescriptions((current) =>
      current.some(({ id }) => id === prescription.id)
        ? current.map((rx) => (rx.id === prescription.id ? prescription : rx))
        : [prescription, ...current],
    );
    setSafety(fresh);
    setOpenId(prescription.id);
    setDirty(false);
  }
  const onSaved: OnRxSaved = (saved, text) => {
    store(saved);
    setSigning(false);
    setNotice(text ?? null);
  };
  const onReview: OnRxSaved = (saved) => {
    store(saved);
    setNotice(null);
    setSigning(true);
  };

  const open = prescriptions.find(({ id }) => id === openId);
  const formProps = options && {
    patientId,
    safety,
    options,
    canSign,
    timeZone,
    onSaved,
    onReview,
    onDirtyChange: setDirty,
    onClose: () => show(null),
  };

  return (
    <section aria-label="Prescriptions" className="mt-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-5 py-3.5">
        <div>
          <h2 className="font-semibold text-slate-900">Prescriptions ({prescriptions.length})</h2>
          <p className="text-xs text-slate-500">
            Newest first. Prescriptions are recorded here only. Nothing is sent to a pharmacy yet.
          </p>
        </div>
        {canEdit && openId !== NEW_RX && (
          <button
            type="button"
            onClick={() => show(NEW_RX)}
            className="rounded-md bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800"
          >
            + New Prescription
          </button>
        )}
      </div>

      {openId === NEW_RX && formProps && (
        <section aria-label="New prescription" className="mb-4 rounded-lg border border-teal-200 bg-white px-5 py-4">
          <h2 className="mb-3 font-semibold text-slate-900">New prescription</h2>
          <RxForm {...formProps} rx={null} />
        </section>
      )}

      <RxList
        prescriptions={prescriptions}
        openId={openId}
        timeZone={timeZone}
        onToggle={(id) => show(id === openId ? null : id)}
      >
        {open && (
          <>
            {notice && <Notice tone="info">{notice}</Notice>}
            {open.status === "DRAFT" && formProps ? (
              // A new key after each save, so the form starts from what was stored.
              <RxForm key={`${open.id}-${open.updatedAt}`} {...formProps} rx={open} />
            ) : (
              <RxDetail
                key={open.id}
                patientId={patientId}
                rx={open}
                sharedMedication={prescriptions.some(
                  (rx) => rx.id !== open.id && isLive(rx.status) && rx.medication !== null && rx.medication.id === open.medication?.id,
                )}
                medicationCurrent={safety.medications.some(({ id }) => id === open.medication?.id)}
                canEdit={canEdit}
                timeZone={timeZone}
                onSaved={onSaved}
              />
            )}
          </>
        )}
      </RxList>

      {signing && open?.status === "DRAFT" && (
        <SignRxDialog
          key={`${open.id}-${open.updatedAt}`}
          patientId={patientId}
          userId={userId}
          rx={open}
          safety={safety}
          onSaved={onSaved}
          onClose={() => setSigning(false)}
        />
      )}
    </section>
  );
}
