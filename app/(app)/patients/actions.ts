"use server";

import { ForbiddenError, getCurrentSession, getEffectivePermissions } from "@/src/lib/auth";
import { todayIn } from "@/src/lib/patient-format";
import { type FieldErrors, type FormValues, formDataToValues, parsePatientForm } from "@/src/lib/patient-input";
import {
  createPatient,
  EDIT_PATIENTS,
  getOrganizationTimezone,
  PatientInputError,
  revealSsnLast4,
  updatePatient,
  VIEW_PATIENTS,
} from "@/src/lib/patients";

export type PatientFormState = {
  errors: FieldErrors;
  values: FormValues;
  submissions: number;
  /** Set when the save worked; the form then opens the chart. */
  savedId?: string;
};

/**
 * Creates a patient (patientId null) or saves an edit. Returns the saved id, or
 * the errors and the submitted values when the form needs fixing. The form
 * opens the chart itself: a redirect here renders the chart twice, which would
 * record two VIEW audit entries.
 */
export async function savePatient(
  patientId: string | null,
  previous: PatientFormState,
  formData: FormData,
): Promise<PatientFormState> {
  const values = formDataToValues(formData);
  // The SSN is never sent back to the browser: after an error it must be typed again.
  const safeValues: FormValues = { ...values };
  delete safeValues.ssnLast4;
  const failed = (errors: FieldErrors): PatientFormState => ({
    errors,
    values: safeValues,
    submissions: previous.submissions + 1,
  });

  const session = await getCurrentSession();
  if (!session) return failed({ form: "You are not signed in." });
  const permissions = await getEffectivePermissions(session.userId, session.organizationId);
  if (!permissions.has(EDIT_PATIENTS)) return failed({ form: "You don't have permission to edit patients." });

  const today = todayIn(await getOrganizationTimezone(session.organizationId));
  const parsed = parsePatientForm(values, { today, isEdit: patientId !== null });
  if (!parsed.ok) return failed({ form: "Please fix the highlighted fields.", ...parsed.errors });

  let savedId: string;
  try {
    if (patientId === null) {
      savedId = await createPatient(session, parsed.input);
    } else {
      await updatePatient(session, patientId, parsed.input, values.updatedAt ?? "");
      savedId = patientId;
    }
  } catch (error) {
    if (error instanceof PatientInputError) {
      return failed(error.field === "form" ? { form: error.message } : { form: error.message, [error.field]: error.message });
    }
    if (error instanceof ForbiddenError) return failed({ form: "You don't have permission to edit patients." });
    console.error("Saving a patient failed:", error);
    return failed({ form: "Couldn't save this patient. Please try again." });
  }

  return { errors: {}, values: safeValues, submissions: previous.submissions, savedId };
}

export type RevealSsnResult = { ok: true; last4: string } | { ok: false; error: string };

/** Shows the SSN last 4. Every reveal is recorded in the audit log. */
export async function revealSsn(patientId: string): Promise<RevealSsnResult> {
  const session = await getCurrentSession();
  if (!session) return { ok: false, error: "You are not signed in." };
  const permissions = await getEffectivePermissions(session.userId, session.organizationId);
  if (!permissions.has(VIEW_PATIENTS)) return { ok: false, error: "You don't have permission to view patients." };
  if (typeof patientId !== "string") return { ok: false, error: "Patient not found." };

  try {
    return { ok: true, last4: await revealSsnLast4(session, patientId) };
  } catch (error) {
    if (error instanceof PatientInputError) return { ok: false, error: error.message };
    console.error("Revealing an SSN failed:", error);
    return { ok: false, error: "Couldn't reveal the SSN. Please try again." };
  }
}
