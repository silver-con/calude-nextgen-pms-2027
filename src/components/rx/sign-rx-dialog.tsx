"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { signRxAction } from "@/app/(app)/patients/[patientId]/rx/actions";
import { findAllergyMatches } from "@/src/lib/allergy-match";
import { EPCS_NOTICE, isControlled, type RxItem, type RxSafety, suggestMedication } from "@/src/lib/rx-format";
import { Notice } from "../clinical/ui";
import { INPUT_CLASS } from "../form-fields";
import { refillsText } from "./rx-list";
import { AllergyWarning } from "./safety";
import { type OnRxSaved, useRxSave } from "./use-rx-save";

/** Shows a saved draft in full, lists what blocks signing, and signs it. */
export function SignRxDialog({
  patientId,
  userId,
  rx,
  safety,
  onSaved,
  onClose,
}: {
  patientId: string;
  userId: string;
  rx: RxItem;
  safety: RxSafety;
  onSaved: OnRxSaved;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const suggested = suggestMedication(rx, safety.medications);
  const [medicationId, setMedicationId] = useState(suggested?.id ?? "");
  const { pending, errors, save } = useRxSave();
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  useLayoutEffect(() => {
    const dialog = ref.current;
    return () => dialog?.close();
  }, []);

  const matches = findAllergyMatches(rx, safety.allergies);
  const blockers = [
    isControlled(rx.deaSchedule) && EPCS_NOTICE,
    rx.prescriber.id !== userId &&
      `This prescription names ${rx.prescriber.name} as the prescriber. They can sign it, or you can change the prescriber to yourself first.`,
    !rx.pharmacyName && "Add a pharmacy.",
    matches.length > 0 && !rx.allergyOverrideReason && "Enter an allergy override reason.",
  ].filter((text): text is string => Boolean(text));
  const ready = blockers.length === 0;

  const facts: [string, string][] = [
    ["Directions", rx.sig],
    ["Quantity", `${rx.quantity} ${rx.quantityUnit}, ${rx.daysSupply} days, ${refillsText(rx.refills)}`],
    ...(rx.dispenseAsWritten ? [["Substitution", "Dispense as written (DAW-1)"] as [string, string]] : []),
    ...(rx.pharmacyNotes ? [["Notes to pharmacist", rx.pharmacyNotes] as [string, string]] : []),
    ["Pharmacy", [rx.pharmacyName, rx.pharmacyNcpdpId && `NCPDP ${rx.pharmacyNcpdpId}`].filter(Boolean).join(" · ") || "None"],
    ["Prescriber", rx.prescriber.name],
    ...(matches.length > 0 && rx.allergyOverrideReason
      ? [["Allergy override", rx.allergyOverrideReason] as [string, string]]
      : []),
  ];

  return (
    <dialog
      ref={ref}
      aria-labelledby="sign-rx-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!pending) onClose();
      }}
      className="m-auto w-full max-w-lg rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-800 shadow-xl backdrop:bg-slate-900/40"
    >
      <h2 id="sign-rx-title" className="text-lg font-semibold text-slate-900">
        {ready ? `Sign ${rx.rxNumber}?` : `${rx.rxNumber} isn't ready to sign`}
      </h2>
      <p className="mt-3 text-base font-semibold text-slate-900">{rx.medicationName}</p>
      <dl className="mt-2 mb-4 grid grid-cols-[8.5rem_1fr] gap-x-3 gap-y-1.5">
        {facts.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-slate-500">{label}</dt>
            <dd className="text-slate-900">{value}</dd>
          </div>
        ))}
      </dl>
      <AllergyWarning matches={matches} />
      {errors.form && <Notice tone="error">{errors.form}</Notice>}

      {ready ? (
        <>
          <label className="block text-xs font-medium text-slate-700">
            Clinical Profile medication
            <select value={medicationId} onChange={(event) => setMedicationId(event.target.value)} disabled={pending} className={INPUT_CLASS}>
              <option value="">Add as a new medication</option>
              {safety.medications.map((medication) => (
                <option key={medication.id} value={medication.id}>
                  Update: {medication.medicationName}
                </option>
              ))}
            </select>
          </label>
          {suggested && medicationId === "" && (
            <p className="mt-1 text-xs text-amber-800">
              {suggested.medicationName} is already on the list. Adding a new one would list it twice.
            </p>
          )}
          {medicationId !== "" && (
            <p className="mt-1 text-xs text-slate-500">
              Its name, strength, route and directions will change to match this prescription.
            </p>
          )}
          <p className="mt-4">
            The prescription can&apos;t be changed after signing. It is recorded here only:{" "}
            <strong>nothing is sent to the pharmacy yet.</strong>
          </p>
        </>
      ) : (
        <ul className="list-disc space-y-1 pl-5">
          {blockers.map((blocker) => (
            <li key={blocker}>{blocker}</li>
          ))}
        </ul>
      )}

      <div className="mt-6 flex justify-end gap-2">
        <button
          type="button"
          onClick={onClose}
          disabled={pending}
          className="rounded-md px-4 py-2 font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-60"
        >
          Back to draft
        </button>
        {ready && (
          <button
            type="button"
            disabled={pending}
            onClick={() => save(() => signRxAction({ patientId, rxId: rx.id, updatedAt: rx.updatedAt }, medicationId), onSaved)}
            className="rounded-md bg-teal-700 px-4 py-2 font-medium text-white hover:bg-teal-800 disabled:opacity-60"
          >
            {pending ? "Signing…" : "Sign Prescription"}
          </button>
        )}
      </div>
    </dialog>
  );
}
