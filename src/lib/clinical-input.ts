// Checks Clinical Profile form input before it reaches the database. The rules
// mirror the CHECK constraints in the clinical profile migration, so staff see
// a clear message instead of a database error.
import {
  AllergenType,
  AllergySeverity,
  AllergyStatus,
  MedicationRoute,
  MedicationStatus,
  ProblemStatus,
} from "@/app/generated/prisma/enums";
import type { ClinicalErrors } from "./clinical-format";

export type Parsed<T> = { ok: true; input: T } | { ok: false; errors: ClinicalErrors };

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const ICD10 = /^[A-Z][0-9][0-9A-Z](\.[0-9A-Z]{1,4})?$/;

/** Reads a FormData field as trimmed text; empty becomes null. */
function text(formData: FormData, name: string): string | null {
  const value = formData.get(name);
  if (typeof value !== "string") return null;
  const trimmed = value.trim().replace(/\s+/g, " ");
  return trimmed === "" ? null : trimmed;
}

function oneOf<T extends string>(values: Record<string, T>, value: string | null): T | null {
  return value !== null && (Object.values(values) as string[]).includes(value) ? (value as T) : null;
}

function isRealDate(iso: string) {
  if (!ISO_DATE.test(iso)) return false;
  const date = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(iso);
}

/** Converts a YYYY-MM-DD string to the UTC-midnight Date that @db.Date expects. */
export function dateFromIso(iso: string): Date {
  return new Date(`${iso}T00:00:00Z`);
}

class Checker {
  readonly errors: ClinicalErrors = {};

  constructor(private readonly formData: FormData) {}

  get ok() {
    return Object.keys(this.errors).length === 0;
  }

  fail(name: string, message: string) {
    this.errors[name] ??= message;
  }

  text(name: string, label: string, max: number, required = false): string | null {
    const value = text(this.formData, name);
    if (value === null) {
      if (required) this.fail(name, `${label} is required.`);
      return null;
    }
    if (value.length > max) this.fail(name, `${label} must be ${max} characters or fewer.`);
    return value;
  }

  /** A date that is not in the future (clinic's today). */
  pastDate(name: string, label: string, today: string): string | null {
    const value = text(this.formData, name);
    if (value === null) return null;
    if (!isRealDate(value)) {
      this.fail(name, `Enter ${label.toLowerCase()} as a valid date.`);
      return null;
    }
    if (value > today) this.fail(name, `${label} can't be in the future.`);
    if (value < "1900-01-01") this.fail(name, `${label} is too far in the past.`);
    return value;
  }

  number(name: string, label: string, min: number, max: number, { integer = false, decimals = 1 } = {}): number | null {
    const value = text(this.formData, name);
    if (value === null) return null;
    const pattern = integer ? /^\d+$/ : new RegExp(`^\\d+(\\.\\d{1,${decimals}})?$`);
    const number = Number(value);
    if (!pattern.test(value) || !Number.isFinite(number)) {
      this.fail(name, integer ? `${label} must be a whole number.` : `${label} must be a number (up to ${decimals} decimals).`);
      return null;
    }
    if (number < min || number > max) {
      this.fail(name, `${label} must be between ${min} and ${max}.`);
      return null;
    }
    return number;
  }

  choice<T extends string>(name: string, label: string, values: Record<string, T>, required = false): T | null {
    const raw = text(this.formData, name);
    if (raw === null) {
      if (required) this.fail(name, `Choose ${label.toLowerCase()}.`);
      return null;
    }
    const value = oneOf(values, raw);
    if (value === null) this.fail(name, `Choose a valid ${label.toLowerCase()}.`);
    return value;
  }
}

// ─── Allergy ────────────────────────────────────────────────

export type AllergyInput = {
  allergenType: AllergenType;
  substanceName: string;
  reaction: string | null;
  severity: AllergySeverity | null;
  onsetDate: string | null;
};

export function parseAllergyForm(formData: FormData, today: string): Parsed<AllergyInput> {
  const check = new Checker(formData);
  const allergenType = check.choice("allergenType", "Allergy type", AllergenType, true);
  const substanceName = check.text("substanceName", "Substance", 200, true);
  const reaction = check.text("reaction", "Reaction", 500);
  const severity = check.choice("severity", "Severity", AllergySeverity);
  const onsetDate = check.pastDate("onsetDate", "Onset date", today);
  if (!check.ok || !allergenType || !substanceName) return { ok: false, errors: check.errors };
  return { ok: true, input: { allergenType, substanceName, reaction, severity, onsetDate } };
}

export function parseAllergyStatus(value: unknown): AllergyStatus | null {
  return typeof value === "string" ? oneOf(AllergyStatus, value) : null;
}

// ─── Problem ────────────────────────────────────────────────

export type ProblemInput = {
  icd10Code: string;
  description: string;
  status: ProblemStatus;
  onsetDate: string | null;
  resolvedDate: string | null;
  notes: string | null;
};

/** "e119" or "E11.9" → "E11.9". Codes are stored uppercase with the dot. */
export function normalizeIcd10(value: string): string {
  const compact = value.toUpperCase().replace(/[\s.]/g, "");
  return compact.length > 3 ? `${compact.slice(0, 3)}.${compact.slice(3)}` : compact;
}

export function parseProblemForm(formData: FormData, today: string): Parsed<ProblemInput> {
  const check = new Checker(formData);
  const rawCode = check.text("icd10Code", "ICD-10 code", 10, true);
  const icd10Code = rawCode ? normalizeIcd10(rawCode) : null;
  if (icd10Code && !ICD10.test(icd10Code)) {
    check.fail("icd10Code", "Enter an ICD-10-CM code such as I10 or E11.9.");
  }
  const description = check.text("description", "Description", 300, true);
  const status = check.choice("status", "Status", ProblemStatus, true);
  const onsetDate = check.pastDate("onsetDate", "Onset date", today);
  let resolvedDate = check.pastDate("resolvedDate", "Resolved date", today);
  const notes = check.text("notes", "Notes", 2000);

  if (status === "RESOLVED") {
    resolvedDate ??= today;
    if (onsetDate && resolvedDate < onsetDate) check.fail("resolvedDate", "Resolved date can't be before the onset date.");
  } else {
    resolvedDate = null;
  }
  if (!check.ok || !icd10Code || !description || !status) return { ok: false, errors: check.errors };
  return { ok: true, input: { icd10Code, description, status, onsetDate, resolvedDate, notes } };
}

export function parseProblemStatus(value: unknown): ProblemStatus | null {
  return typeof value === "string" ? oneOf(ProblemStatus, value) : null;
}

/** A resolved date for a status change: YYYY-MM-DD, not in the future. */
export function parseResolvedDate(value: unknown, today: string): string | null {
  if (typeof value !== "string" || !isRealDate(value) || value > today) return null;
  return value;
}

// ─── Medication ─────────────────────────────────────────────

export type MedicationInput = {
  medicationName: string;
  dosage: string | null;
  route: MedicationRoute | null;
  frequency: string | null;
  sig: string | null;
  status: MedicationStatus;
  startDate: string | null;
  prescribedByName: string | null;
};

export function parseMedicationForm(formData: FormData, today: string): Parsed<MedicationInput> {
  const check = new Checker(formData);
  const medicationName = check.text("medicationName", "Medication", 200, true);
  const dosage = check.text("dosage", "Dosage", 50);
  const route = check.choice("route", "Route", MedicationRoute);
  const frequency = check.text("frequency", "Frequency", 100);
  const sig = check.text("sig", "Sig", 1000);
  const status = check.choice("status", "Status", { ACTIVE: "ACTIVE", ON_HOLD: "ON_HOLD" } as const, true);
  const startDate = check.pastDate("startDate", "Start date", today);
  const prescribedByName = check.text("prescribedByName", "Prescriber", 200);
  if (!check.ok || !medicationName || !status) return { ok: false, errors: check.errors };
  return { ok: true, input: { medicationName, dosage, route, frequency, sig, status, startDate, prescribedByName } };
}

/** Status changes offered on the card. Completed is set only by later features. */
export function parseMedicationStatus(value: unknown): "ACTIVE" | "ON_HOLD" | "DISCONTINUED" | null {
  return value === "ACTIVE" || value === "ON_HOLD" || value === "DISCONTINUED" ? value : null;
}

// ─── Vitals ─────────────────────────────────────────────────

export type VitalInput = {
  recordedAt: Date;
  heightInches: number | null;
  weightLbs: number | null;
  bpSystolic: number | null;
  bpDiastolic: number | null;
  heartRate: number | null;
  respiratoryRate: number | null;
  tempFahrenheit: number | null;
  spo2Percent: number | null;
  painScore: number | null;
  notes: string | null;
};

/** The current wall-clock time in a time zone, as YYYY-MM-DDTHH:mm. */
export function localDateTimeIn(timeZone: string, date = new Date()): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

/** A wall-clock time (YYYY-MM-DDTHH:mm) in a time zone, as a UTC Date. */
export function zonedTimeToUtc(local: string, timeZone: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)) return null;
  const guess = new Date(`${local}:00Z`);
  if (Number.isNaN(guess.getTime())) return null;
  // Shift by the zone's offset; repeat once so times near a DST change land right.
  let result = guess;
  for (let i = 0; i < 2; i++) {
    const shown = new Date(`${localDateTimeIn(timeZone, result)}:00Z`);
    result = new Date(result.getTime() + (guess.getTime() - shown.getTime()));
  }
  return result;
}

export function parseVitalForm(formData: FormData, timeZone: string, now = new Date()): Parsed<VitalInput> {
  const check = new Checker(formData);
  const local = text(formData, "recordedAt");
  const recordedAt = local ? zonedTimeToUtc(local, timeZone) : null;
  if (!local) check.fail("recordedAt", "Enter when the vitals were taken.");
  else if (!recordedAt) check.fail("recordedAt", "Enter a valid date and time.");
  else if (recordedAt.getTime() > now.getTime() + 5 * 60_000) check.fail("recordedAt", "Time taken can't be in the future.");
  else if (recordedAt.getFullYear() < 1900) check.fail("recordedAt", "Time taken is too far in the past.");

  const heightInches = check.number("heightInches", "Height (in)", 10, 108, { decimals: 2 });
  const weightLbs = check.number("weightLbs", "Weight (lb)", 0.5, 1500, { decimals: 2 });
  const bpSystolic = check.number("bpSystolic", "Systolic", 40, 300, { integer: true });
  const bpDiastolic = check.number("bpDiastolic", "Diastolic", 20, 200, { integer: true });
  const heartRate = check.number("heartRate", "Heart rate", 20, 300, { integer: true });
  const respiratoryRate = check.number("respiratoryRate", "Respiratory rate", 4, 80, { integer: true });
  const tempFahrenheit = check.number("tempFahrenheit", "Temperature (°F)", 85, 115);
  const spo2Percent = check.number("spo2Percent", "SpO2", 50, 100, { integer: true });
  const painScore = check.number("painScore", "Pain", 0, 10, { integer: true });
  const notes = check.text("notes", "Notes", 1000);

  const bpGiven = [text(formData, "bpSystolic"), text(formData, "bpDiastolic")].filter(Boolean).length;
  if (bpGiven === 1) check.fail("bpSystolic", "Enter both systolic and diastolic, or neither.");
  if (bpSystolic !== null && bpDiastolic !== null && bpSystolic <= bpDiastolic) {
    check.fail("bpSystolic", "Systolic must be higher than diastolic.");
  }
  // BMI is computed and range-checked only by the database trigger.
  const measurements = [heightInches, weightLbs, bpSystolic, heartRate, respiratoryRate, tempFahrenheit, spo2Percent, painScore];
  if (check.ok && measurements.every((value) => value === null)) {
    check.fail("form", "Enter at least one measurement.");
  }

  if (!check.ok || !recordedAt) return { ok: false, errors: check.errors };
  return {
    ok: true,
    input: {
      recordedAt,
      heightInches,
      weightLbs,
      bpSystolic,
      bpDiastolic,
      heartRate,
      respiratoryRate,
      tempFahrenheit,
      spo2Percent,
      painScore,
      notes,
    },
  };
}
