// Labels, badge styles and plain data shapes for the Clinical Profile. Safe to
// import from client components: no database access here.
import type {
  AllergenType,
  AllergySeverity,
  AllergyStatus,
  MedicationRoute,
  MedicationStatus,
  ProblemStatus,
} from "@/app/generated/prisma/enums";

export const ALLERGEN_TYPE_LABELS: Record<AllergenType, string> = {
  MEDICATION: "Medication",
  FOOD: "Food",
  ENVIRONMENTAL: "Environmental",
  OTHER: "Other",
};

export const SEVERITY_LABELS: Record<AllergySeverity, string> = {
  MILD: "Mild",
  MODERATE: "Moderate",
  SEVERE: "Severe",
  LIFE_THREATENING: "Life-threatening",
};

export const ALLERGY_STATUS_LABELS: Record<AllergyStatus, string> = {
  ACTIVE: "Active",
  INACTIVE: "Inactive",
  RESOLVED: "Resolved",
};

export const PROBLEM_STATUS_LABELS: Record<ProblemStatus, string> = {
  ACTIVE: "Active",
  CHRONIC: "Chronic",
  RESOLVED: "Resolved",
  RULE_OUT: "Rule out",
};

export const ROUTE_LABELS: Record<MedicationRoute, string> = {
  ORAL: "Oral",
  TOPICAL: "Topical",
  INJECTION: "Injection",
  INHALATION: "Inhalation",
  OTHER: "Other",
};

export const MEDICATION_STATUS_LABELS: Record<MedicationStatus, string> = {
  ACTIVE: "Active",
  DISCONTINUED: "Discontinued",
  COMPLETED: "Completed",
  ON_HOLD: "On hold",
};

/** Most dangerous first; unknown severity sorts after mild. */
const SEVERITY_RANK: Record<AllergySeverity, number> = { LIFE_THREATENING: 0, SEVERE: 1, MODERATE: 2, MILD: 3 };

export function bySeverity<T extends { severity: AllergySeverity | null; substanceName: string }>(a: T, b: T) {
  const rank = (item: T) => (item.severity ? SEVERITY_RANK[item.severity] : 4);
  return rank(a) - rank(b) || a.substanceName.localeCompare(b.substanceName);
}

/** Chip colors: red for life-threatening, amber for severe, neutral otherwise. */
export function severityChipClass(severity: AllergySeverity | null) {
  if (severity === "LIFE_THREATENING") return "border-red-300 bg-red-100 text-red-900";
  if (severity === "SEVERE") return "border-amber-300 bg-amber-100 text-amber-900";
  return "border-slate-200 bg-white text-slate-800";
}

export const PROBLEM_STATUS_CLASS: Record<ProblemStatus, string> = {
  ACTIVE: "bg-teal-50 text-teal-800",
  CHRONIC: "bg-indigo-50 text-indigo-800",
  RULE_OUT: "bg-amber-50 text-amber-800",
  RESOLVED: "bg-slate-100 text-slate-600",
};

export const MEDICATION_STATUS_CLASS: Record<MedicationStatus, string> = {
  ACTIVE: "bg-emerald-50 text-emerald-800",
  ON_HOLD: "bg-amber-50 text-amber-800",
  DISCONTINUED: "bg-slate-100 text-slate-600",
  COMPLETED: "bg-slate-100 text-slate-600",
};

// ─── Data sent to the browser ───────────────────────────────
// Dates are YYYY-MM-DD, times are ISO strings, decimals are numbers.

export type AllergyItem = {
  id: string;
  allergenType: AllergenType;
  substanceName: string;
  reaction: string | null;
  severity: AllergySeverity | null;
  status: AllergyStatus;
  onsetDate: string | null;
  updatedAt: string;
};

export type NkdaState = { recordedAt: string; recordedBy: string } | null;

export type AllergySection = { allergies: AllergyItem[]; nkda: NkdaState };

export type ProblemItem = {
  id: string;
  icd10Code: string;
  description: string;
  status: ProblemStatus;
  onsetDate: string | null;
  resolvedDate: string | null;
  notes: string | null;
  updatedAt: string;
};

export type MedicationItem = {
  id: string;
  medicationName: string;
  dosage: string | null;
  route: MedicationRoute | null;
  frequency: string | null;
  sig: string | null;
  status: MedicationStatus;
  startDate: string | null;
  endDate: string | null;
  prescribedByName: string | null;
  updatedAt: string;
};

export type VitalItem = {
  id: string;
  recordedAt: string;
  recordedBy: string;
  heightInches: number | null;
  weightLbs: number | null;
  bmi: number | null;
  bpSystolic: number | null;
  bpDiastolic: number | null;
  heartRate: number | null;
  respiratoryRate: number | null;
  tempFahrenheit: number | null;
  spo2Percent: number | null;
  painScore: number | null;
  notes: string | null;
};

/** One line for a queue, such as "BP 128/82 · HR 76 · Temp 98.6 °F · SpO2 98%". */
export function vitalsSummary(
  vital: Pick<VitalItem, "bpSystolic" | "bpDiastolic" | "heartRate" | "tempFahrenheit" | "spo2Percent" | "weightLbs" | "painScore">,
): string {
  return [
    vital.bpSystolic !== null && `BP ${vital.bpSystolic}/${vital.bpDiastolic}`,
    vital.heartRate !== null && `HR ${vital.heartRate}`,
    vital.tempFahrenheit !== null && `Temp ${vital.tempFahrenheit} °F`,
    vital.spo2Percent !== null && `SpO2 ${vital.spo2Percent}%`,
    vital.weightLbs !== null && `${vital.weightLbs} lb`,
    vital.painScore !== null && `Pain ${vital.painScore}/10`,
  ]
    .filter(Boolean)
    .join(" · ");
}

export type ClinicalProfileData = AllergySection & {
  problems: ProblemItem[];
  medications: MedicationItem[];
  vitals: VitalItem[];
};

/** Field errors keyed by input name; "form" is the message for the whole form. */
export type ClinicalErrors = Record<string, string>;

export type ActionResult<T> = { ok: true; data: T; notice?: string } | { ok: false; errors: ClinicalErrors };

/** YYYY-MM-DD as MM/DD/YYYY. */
export function formatIsoDate(iso: string | null): string {
  if (!iso) return "";
  const [year, month, day] = iso.split("-");
  return `${month}/${day}/${year}`;
}

/** An ISO time as "12/20/2026, 9:41 AM" in the clinic's time zone. */
export function formatDateTime(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    month: "2-digit",
    day: "2-digit",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}
