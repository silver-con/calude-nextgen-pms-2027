"use client";

import type { AllergenType, AllergySeverity } from "@/app/generated/prisma/enums";
import { bySeverity, SEVERITY_LABELS, severityChipClass } from "@/src/lib/clinical-format";
import { useOptionalClinicalProfile } from "./clinical-profile-provider";

export type AlertAllergy = {
  id: string;
  allergenType: AllergenType;
  substanceName: string;
  reaction: string | null;
  severity: AllergySeverity | null;
};

/**
 * Persistent clinical alert strip under the patient banner. Shows active
 * allergies by severity, a green NKDA badge, or an "Allergies Not Reviewed"
 * warning. On the Clinical Profile page it follows saves as they happen.
 */
export function AllergyAlertStrip({ allergies, nkda }: { allergies: AlertAllergy[]; nkda: boolean }) {
  const live = useOptionalClinicalProfile();
  const active = [...(live ? live.profile.allergies.filter((allergy) => allergy.status === "ACTIVE") : allergies)].sort(
    bySeverity,
  );
  const isNkda = live ? live.profile.nkda !== null : nkda;
  const hasDrugAllergy = active.some((allergy) => allergy.allergenType === "MEDICATION");
  const notReviewed = !isNkda && active.length === 0;
  const highRisk = active.some((allergy) => allergy.severity === "LIFE_THREATENING" || allergy.severity === "SEVERE");

  const tone = notReviewed
    ? "border-amber-200 bg-amber-50"
    : highRisk
      ? "border-red-200 bg-red-50"
      : active.length > 0
        ? "border-slate-200 bg-slate-50"
        : "border-emerald-200 bg-emerald-50";

  return (
    <div
      role="status"
      aria-label="Clinical alerts"
      className={`flex flex-wrap items-center gap-x-3 gap-y-1.5 border-x px-5 py-2 text-sm ${tone}`}
    >
      <span className="font-semibold text-slate-900">Allergies</span>

      {notReviewed && (
        <span className="rounded-full border border-amber-300 bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
          ⚠ Allergies Not Reviewed
        </span>
      )}

      {isNkda && (
        <span className="rounded-full border border-emerald-300 bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-900">
          ✓ NKDA (No Known Drug Allergies)
        </span>
      )}

      {active.length > 0 && (
        <ul aria-label="Active allergies" className="flex flex-wrap gap-1.5">
          {active.map((allergy) => (
            <li
              key={allergy.id}
              className={`rounded-full border px-2.5 py-0.5 text-xs ${severityChipClass(allergy.severity)}`}
            >
              <span className="font-semibold">{allergy.substanceName}</span>
              {allergy.reaction && <> · {allergy.reaction}</>}
              {allergy.severity && <> · {SEVERITY_LABELS[allergy.severity]}</>}
            </li>
          ))}
        </ul>
      )}

      {!isNkda && active.length > 0 && !hasDrugAllergy && (
        <span className="text-xs font-medium text-amber-800">Drug allergies not reviewed</span>
      )}
    </div>
  );
}
