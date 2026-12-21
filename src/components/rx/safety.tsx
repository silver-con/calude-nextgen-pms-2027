"use client";

import type { AllergyMatch } from "@/src/lib/allergy-match";
import { MEDICATION_STATUS_CLASS, MEDICATION_STATUS_LABELS, SEVERITY_LABELS, severityChipClass } from "@/src/lib/clinical-format";
import { EPCS_NOTICE, type RxSafety } from "@/src/lib/rx-format";
import { Badge } from "../clinical/ui";

/** Red banner for a drug that matches an active allergy. */
export function AllergyWarning({ matches, children }: { matches: AllergyMatch[]; children?: React.ReactNode }) {
  if (matches.length === 0) return null;
  return (
    <div role="alert" className="mb-4 rounded-md border-2 border-red-600 bg-red-50 px-4 py-3 text-sm text-red-900">
      <p className="font-bold">⚠ ALLERGY ALERT: this drug matches an active allergy</p>
      <ul className="mt-1 list-disc pl-5">
        {matches.map(({ allergy, family }) => (
          <li key={allergy.id}>
            <strong>{allergy.substanceName}</strong>
            {[allergy.severity && SEVERITY_LABELS[allergy.severity], allergy.reaction].filter(Boolean).length > 0 &&
              ` (${[allergy.severity && SEVERITY_LABELS[allergy.severity], allergy.reaction].filter(Boolean).join(": ")})`}
            {family && `. Same drug family: ${family}.`}
          </li>
        ))}
      </ul>
      {children}
    </div>
  );
}

export function ControlledNotice() {
  return (
    <p role="status" className="mb-4 rounded-md border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
      <span className="font-semibold">Controlled substance.</span> {EPCS_NOTICE}
    </p>
  );
}

/** Active allergies and current medications, shown beside the prescription. */
export function SafetyPanel({ safety }: { safety: RxSafety }) {
  const { allergies, nkda, medications } = safety;
  return (
    <aside aria-label="Allergies and current medications" className="space-y-4 rounded-md border border-slate-200 bg-slate-50 p-4 text-sm">
      <div>
        <h3 className="text-xs font-semibold tracking-wide text-slate-600 uppercase">Active allergies</h3>
        {allergies.length > 0 ? (
          <ul className="mt-1.5 flex flex-wrap gap-1.5">
            {allergies.map((allergy) => (
              <li key={allergy.id} className={`rounded border px-2 py-0.5 text-xs ${severityChipClass(allergy.severity)}`}>
                <span className="font-semibold">{allergy.substanceName}</span>
                {allergy.reaction && ` · ${allergy.reaction}`}
              </li>
            ))}
          </ul>
        ) : (
          <p className={`mt-1 ${nkda ? "text-slate-700" : "font-medium text-amber-800"}`}>
            {nkda ? "No known drug allergies" : "Allergies not reviewed. Ask the patient before prescribing."}
          </p>
        )}
      </div>
      <div>
        <h3 className="text-xs font-semibold tracking-wide text-slate-600 uppercase">Current medications</h3>
        {medications.length === 0 && <p className="mt-1 text-slate-600">None recorded.</p>}
        <ul className="mt-1.5 space-y-2">
          {medications.map((medication) => (
            <li key={medication.id}>
              <span className="font-medium text-slate-900">{medication.medicationName}</span>
              {medication.status === "ON_HOLD" && (
                <span className="ml-1.5">
                  <Badge className={MEDICATION_STATUS_CLASS.ON_HOLD}>{MEDICATION_STATUS_LABELS.ON_HOLD}</Badge>
                </span>
              )}
              {medication.sig && <span className="block text-xs text-slate-600">{medication.sig}</span>}
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-slate-500">Drug interactions are not checked automatically.</p>
      </div>
    </aside>
  );
}
