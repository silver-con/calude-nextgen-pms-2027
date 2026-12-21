"use client";

import Link from "next/link";
import { useLayoutEffect, useState } from "react";
import { acceptRxAction, endRxAction, type RxRef } from "@/app/(app)/patients/[patientId]/rx/actions";
import { formatDateTime, ROUTE_LABELS } from "@/src/lib/clinical-format";
import { canAccept, DEA_LABELS, isLive, type RxItem } from "@/src/lib/rx-format";
import { ConfirmDialog } from "../billing/confirm-dialog";
import { Notice } from "../clinical/ui";
import { refillsText } from "./rx-list";
import { type OnRxSaved, useRxSave } from "./use-rx-save";

/** A signed prescription: read-only, with the steps that are left. */
export function RxDetail({
  patientId,
  rx,
  sharedMedication,
  medicationCurrent,
  canEdit,
  timeZone,
  onSaved,
}: {
  patientId: string;
  rx: RxItem;
  /** Another signed prescription uses the same medication, so it stays active. */
  sharedMedication: boolean;
  /** The linked medication is still Active or On hold. */
  medicationCurrent: boolean;
  canEdit: boolean;
  timeZone: string;
  onSaved: OnRxSaved;
}) {
  const [ending, setEnding] = useState<"CANCELLED" | "DISCONTINUED" | null>(null);
  const [stop, setStop] = useState(false);
  const { pending, errors, save } = useRxSave();
  // The page can be hidden and kept, so a modal must not come back with it.
  useLayoutEffect(() => () => setEnding(null), []);

  const ref: RxRef = { patientId, rxId: rx.id, updatedAt: rx.updatedAt };
  const time = (iso: string | null) => (iso ? formatDateTime(iso, timeZone) : null);
  const medicationName = rx.medication?.medicationName ?? "The medication";
  const canStop = medicationCurrent && !sharedMedication;

  const facts: [string, React.ReactNode][] = [
    ["Directions", rx.sig],
    ["Quantity", `${rx.quantity} ${rx.quantityUnit} · ${rx.daysSupply} days · ${refillsText(rx.refills)}`],
    ["Substitution", rx.dispenseAsWritten ? "Dispense as written (DAW-1)" : "Allowed"],
    ["Generic name", rx.genericName],
    ["Form and route", `${rx.dosageForm} · ${ROUTE_LABELS[rx.route]}`],
    ["DEA schedule", DEA_LABELS[rx.deaSchedule]],
    ["RxNorm / NDC", [rx.rxNormCode, rx.ndcCode].map((code) => code ?? "—").join(" / ")],
    ["Pharmacy", [rx.pharmacyName, rx.pharmacyNcpdpId && `NCPDP ${rx.pharmacyNcpdpId}`].filter(Boolean).join(" · ")],
    ["Pharmacy contact", [rx.pharmacyPhone, rx.pharmacyAddress].filter(Boolean).join(" · ") || null],
    ["Notes to pharmacist", rx.pharmacyNotes],
    ["Signed", `${rx.prescriber.name}, ${time(rx.signedAt)}`],
    ["Accepted by pharmacy", time(rx.pharmacyAcceptedAt)],
    ["Facility", rx.location.name],
    ["Entered by", rx.createdBy],
    ["Clinical Profile medication", rx.medication?.medicationName],
    [
      "Linked visit",
      rx.encounter &&
        (canEdit || rx.encounter.status !== "DRAFT" ? (
          // No prefetch: opening a note is an audited VIEW.
          <Link
            href={`/patients/${patientId}/encounters/${rx.encounter.id}`}
            prefetch={false}
            className="font-medium text-teal-700 hover:underline"
          >
            {time(rx.encounter.encounterDate)}
          </Link>
        ) : (
          time(rx.encounter.encounterDate)
        )),
    ],
  ];

  return (
    <div>
      {rx.status === "CANCELLED" && (
        <p className="mb-4 rounded-md border border-slate-200 bg-slate-100 px-4 py-2 text-sm text-slate-800">
          <span className="font-semibold">Cancelled {time(rx.cancelledAt)}.</span> {rx.cancellationReason}
        </p>
      )}
      {rx.status === "DISCONTINUED" && (
        <p className="mb-4 rounded-md border border-slate-200 bg-slate-100 px-4 py-2 text-sm text-slate-800">
          <span className="font-semibold">Discontinued {time(rx.discontinuedAt)}.</span> {rx.discontinuationReason}
        </p>
      )}
      {rx.allergyOverrideReason && (
        <p className="mb-4 rounded-md border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-900">
          <span className="font-semibold">Allergy override:</span> {rx.allergyOverrideReason}
        </p>
      )}
      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-slate-500">{label}</dt>
            <dd className="text-slate-900">{value || "—"}</dd>
          </div>
        ))}
      </dl>

      {errors.form && (
        <div className="mt-3">
          <Notice tone="error">{errors.form}</Notice>
        </div>
      )}
      {canEdit && isLive(rx.status) && (
        <div className="mt-4 flex flex-wrap gap-2">
          {canAccept(rx.status) && (
            <button
              type="button"
              disabled={pending}
              onClick={() => save(() => acceptRxAction(ref), onSaved)}
              className="rounded-md bg-teal-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50"
            >
              Mark Accepted by Pharmacy
            </button>
          )}
          {(["CANCELLED", "DISCONTINUED"] as const).map((status) => (
            <button
              key={status}
              type="button"
              disabled={pending}
              onClick={() => {
                setStop(false);
                setEnding(status);
              }}
              className="rounded-md border border-red-200 px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
            >
              {status === "CANCELLED" ? "Cancel Rx" : "Discontinue"}
            </button>
          ))}
        </div>
      )}

      {ending && (
        <ConfirmDialog
          title={ending === "CANCELLED" ? `Cancel ${rx.rxNumber}?` : `Discontinue ${rx.rxNumber}?`}
          reasonLabel="Reason"
          confirmLabel={ending === "CANCELLED" ? "Cancel Prescription" : "Discontinue"}
          onClose={() => setEnding(null)}
          onConfirm={(reason) => {
            setEnding(null);
            save(() => endRxAction(ref, ending, reason, stop), onSaved);
          }}
        >
          <p>This can&apos;t be undone. The app does not tell the pharmacy, so call them if they may still fill it.</p>
          {sharedMedication && medicationCurrent && (
            <p className="mt-2">{medicationName} stays active, because another signed prescription uses it.</p>
          )}
          {ending === "DISCONTINUED" && canStop && (
            <p className="mt-2">{medicationName} will also be marked Discontinued on the Clinical Profile.</p>
          )}
          {ending === "CANCELLED" && canStop && (
            <label className="mt-3 flex items-start gap-2">
              <input
                type="checkbox"
                checked={stop}
                onChange={(event) => setStop(event.target.checked)}
                className="mt-0.5 size-4 accent-teal-700"
              />
              Also mark {medicationName} as Discontinued. Leave this off if the patient keeps taking it.
            </label>
          )}
        </ConfirmDialog>
      )}
    </div>
  );
}
