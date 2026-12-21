"use server";

// Clinical Profile saves. Each one checks clinical.record or soap.edit here and again inside its
// transaction, and returns the section's fresh data instead of re-rendering
// the page, so a save never records an extra VIEW.
import { ForbiddenError, getCurrentSession, getEffectivePermissions, type Session } from "@/src/lib/auth";
import {
  addAllergy,
  addMedication,
  addProblem,
  canRecordClinical,
  ClinicalInputError,
  recordVital,
  setAllergyStatus,
  setMedicationStatus,
  setNkda,
  setProblemStatus,
} from "@/src/lib/clinical";
import type {
  ActionResult,
  AllergySection,
  ClinicalErrors,
  MedicationItem,
  ProblemItem,
  VitalItem,
} from "@/src/lib/clinical-format";
import {
  parseAllergyForm,
  parseAllergyStatus,
  parseMedicationForm,
  parseMedicationStatus,
  parseProblemForm,
  parseProblemStatus,
  parseResolvedDate,
  parseVitalForm,
} from "@/src/lib/clinical-input";
import { todayIn } from "@/src/lib/patient-format";
import { getOrganizationTimezone } from "@/src/lib/patients";

const NO_PERMISSION = "You don't have permission to change clinical information.";

type Context = { session: Session; timezone: string; today: string };

async function withEditor<T>(
  run: (context: Context) => Promise<ActionResult<T>>,
  what: string,
): Promise<ActionResult<T>> {
  const fail = (form: string): ActionResult<T> => ({ ok: false, errors: { form } });
  const session = await getCurrentSession();
  if (!session) return fail("You are not signed in.");
  const permissions = await getEffectivePermissions(session.userId, session.organizationId);
  if (!canRecordClinical(permissions)) return fail(NO_PERMISSION);

  try {
    const timezone = await getOrganizationTimezone(session.organizationId);
    return await run({ session, timezone, today: todayIn(timezone) });
  } catch (error) {
    if (error instanceof ClinicalInputError) {
      const errors: ClinicalErrors = { form: error.message };
      if (error.field !== "form") errors[error.field] = error.message;
      return { ok: false, errors };
    }
    if (error instanceof ForbiddenError) return fail(NO_PERMISSION);
    console.error(`Saving ${what} failed:`, error);
    return fail(`Couldn't save the ${what}. Please try again.`);
  }
}

const invalid = (errors: ClinicalErrors) =>
  ({ ok: false, errors: { form: "Please fix the highlighted fields.", ...errors } }) as const;

const isId = (value: unknown): value is string => typeof value === "string" && value.length <= 64;

// ─── Allergies ──────────────────────────────────────────────

export async function addAllergyAction(
  patientId: string,
  formData: FormData,
): Promise<ActionResult<AllergySection>> {
  return withEditor<AllergySection>(async ({ session, today }) => {
    const parsed = parseAllergyForm(formData, today);
    if (!parsed.ok) return invalid(parsed.errors);
    const { section, notice } = await addAllergy(session, String(patientId), parsed.input);
    return { ok: true, data: section, notice };
  }, "allergy");
}

export async function setAllergyStatusAction(
  patientId: string,
  allergyId: string,
  status: string,
  expectedUpdatedAt: string,
): Promise<ActionResult<AllergySection>> {
  return withEditor<AllergySection>(async ({ session }) => {
    const parsed = parseAllergyStatus(status);
    if (!parsed || !isId(allergyId) || !isId(expectedUpdatedAt)) return { ok: false, errors: { form: "Invalid request." } };
    const { section, notice } = await setAllergyStatus(session, String(patientId), allergyId, parsed, expectedUpdatedAt);
    return { ok: true, data: section, notice };
  }, "allergy");
}

export async function setNkdaAction(patientId: string, on: boolean): Promise<ActionResult<AllergySection>> {
  return withEditor<AllergySection>(async ({ session }) => {
    const { section } = await setNkda(session, String(patientId), on === true);
    return { ok: true, data: section };
  }, "NKDA status");
}

// ─── Problems ───────────────────────────────────────────────

export async function addProblemAction(
  patientId: string,
  formData: FormData,
): Promise<ActionResult<ProblemItem[]>> {
  return withEditor<ProblemItem[]>(async ({ session, today }) => {
    const parsed = parseProblemForm(formData, today);
    if (!parsed.ok) return invalid(parsed.errors);
    return { ok: true, data: await addProblem(session, String(patientId), parsed.input) };
  }, "problem");
}

export async function setProblemStatusAction(
  patientId: string,
  problemId: string,
  status: string,
  resolvedDate: string | null,
  expectedUpdatedAt: string,
): Promise<ActionResult<ProblemItem[]>> {
  return withEditor<ProblemItem[]>(async ({ session, today }) => {
    const parsed = parseProblemStatus(status);
    if (!parsed || !isId(problemId) || !isId(expectedUpdatedAt)) return { ok: false, errors: { form: "Invalid request." } };
    const resolved = parsed === "RESOLVED" ? parseResolvedDate(resolvedDate, today) : null;
    if (parsed === "RESOLVED" && !resolved) {
      return { ok: false, errors: { form: "Enter a resolved date that isn't in the future." } };
    }
    return {
      ok: true,
      data: await setProblemStatus(session, String(patientId), problemId, parsed, resolved, expectedUpdatedAt),
    };
  }, "problem");
}

// ─── Medications ────────────────────────────────────────────

export async function addMedicationAction(
  patientId: string,
  formData: FormData,
): Promise<ActionResult<MedicationItem[]>> {
  return withEditor<MedicationItem[]>(async ({ session, today }) => {
    const parsed = parseMedicationForm(formData, today);
    if (!parsed.ok) return invalid(parsed.errors);
    return { ok: true, data: await addMedication(session, String(patientId), parsed.input) };
  }, "medication");
}

export async function setMedicationStatusAction(
  patientId: string,
  medicationId: string,
  status: string,
  expectedUpdatedAt: string,
): Promise<ActionResult<MedicationItem[]>> {
  return withEditor<MedicationItem[]>(async ({ session, today }) => {
    const parsed = parseMedicationStatus(status);
    if (!parsed || !isId(medicationId) || !isId(expectedUpdatedAt)) {
      return { ok: false, errors: { form: "Invalid request." } };
    }
    return {
      ok: true,
      data: await setMedicationStatus(session, String(patientId), medicationId, parsed, today, expectedUpdatedAt),
    };
  }, "medication");
}

// ─── Vitals ─────────────────────────────────────────────────

export async function recordVitalsAction(
  patientId: string,
  formData: FormData,
): Promise<ActionResult<VitalItem[]>> {
  return withEditor<VitalItem[]>(async ({ session, timezone }) => {
    const parsed = parseVitalForm(formData, timezone);
    if (!parsed.ok) return invalid(parsed.errors);
    return { ok: true, data: await recordVital(session, String(patientId), parsed.input) };
  }, "vitals");
}
