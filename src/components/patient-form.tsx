"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { type PatientFormState, savePatient } from "@/app/(app)/patients/actions";
import {
  CONTACT_METHOD_LABELS,
  GENDER_IDENTITY_SUGGESTIONS,
  LANGUAGES,
  SEX_LABELS,
  US_STATES,
} from "@/src/lib/patient-format";
import type { FieldErrors, FormValues } from "@/src/lib/patient-input";
import { FormSection, SelectField, TextField } from "./form-fields";
import { InsuranceFields } from "./insurance-fields";

const options = (labels: Record<string, string>) => Object.entries(labels).map(([value, label]) => ({ value, label }));

/** Registration and edit form: one page, one card per section. */
export function PatientForm({
  patientId,
  initialValues,
  providers,
  hasSsn = false,
  cancelHref,
}: {
  /** Null to register a new patient. */
  patientId: string | null;
  initialValues: FormValues;
  providers: { id: string; name: string }[];
  hasSsn?: boolean;
  cancelHref: string;
}) {
  const [state, formAction, pending] = useActionState<PatientFormState, FormData>(savePatient.bind(null, patientId), {
    errors: {},
    values: initialValues,
    submissions: 0,
  });
  const router = useRouter();
  const isEdit = patientId !== null;
  const savedId = state.savedId;

  useEffect(() => {
    if (savedId) router.push(`/patients/${savedId}`);
  }, [router, savedId]);
  const errorCount = Object.keys(state.errors).filter((name) => name !== "form").length;

  return (
    <form action={formAction} noValidate className="space-y-5 pb-4">
      {state.errors.form && (
        <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {state.errors.form}
          {errorCount > 0 && ` (${errorCount} ${errorCount === 1 ? "field" : "fields"})`}
        </div>
      )}
      {/* Remount after each attempt, so the fields show what was submitted. */}
      <FormBody
        key={state.submissions}
        values={state.values}
        errors={state.errors}
        providers={providers}
        isEdit={isEdit}
        hasSsn={hasSsn}
      />
      <div className="sticky bottom-0 -mx-4 flex items-center justify-end gap-3 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur md:-mx-8 md:px-8">
        <Link href={cancelHref} className="rounded-md px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100">
          Cancel
        </Link>
        <button
          type="submit"
          disabled={pending || savedId !== undefined}
          className="rounded-md bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-60"
        >
          {pending || savedId ? "Saving…" : isEdit ? "Save changes" : "Register patient"}
        </button>
      </div>
    </form>
  );
}

function FormBody({
  values,
  errors,
  providers,
  isEdit,
  hasSsn,
}: {
  values: FormValues;
  errors: FieldErrors;
  providers: { id: string; name: string }[];
  isEdit: boolean;
  hasSsn: boolean;
}) {
  const field = { values, errors };
  const [hasSecondary, setHasSecondary] = useState(values["SECONDARY.enabled"] === "on");
  const [primaryType, setPrimaryType] = useState(values["PRIMARY.coverageType"] ?? "");

  return (
    <>
      {isEdit && <input type="hidden" name="updatedAt" value={values.updatedAt ?? ""} />}

      <FormSection title="Legal & Preferred Demographics" description="Use the legal name exactly as it appears on the insurance card.">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <TextField name="firstName" label="Legal first name" required autoComplete="off" {...field} />
          <TextField name="middleName" label="Middle name" autoComplete="off" {...field} />
          <TextField name="lastName" label="Legal last name" required autoComplete="off" {...field} />
          <TextField name="preferredName" label="Preferred name" autoComplete="off" {...field} />
          <TextField name="dateOfBirth" label="Date of birth" type="date" required {...field} />
          <SelectField
            name="administrativeSex"
            label="Sex (administrative)"
            required
            placeholder="Choose…"
            options={options(SEX_LABELS)}
            {...field}
          />
          <TextField
            name="genderIdentity"
            label="Gender identity"
            list="gender-identity-options"
            autoComplete="off"
            {...field}
          />
          <SelectField
            name="preferredLanguage"
            label="Preferred language"
            placeholder="Not recorded"
            options={LANGUAGES.map(({ code, label }) => ({ value: code, label }))}
            {...field}
          />
          <datalist id="gender-identity-options">
            {GENDER_IDENTITY_SUGGESTIONS.map((option) => (
              <option key={option} value={option} />
            ))}
          </datalist>
          <TextField
            name="ssnLast4"
            label="SSN (last 4 digits)"
            inputMode="numeric"
            maxLength={4}
            autoComplete="off"
            placeholder={isEdit && hasSsn ? "On file" : "1234"}
            hint={isEdit && hasSsn ? "Leave blank to keep the number on file." : "Optional. Stored encrypted."}
            {...field}
          />
          {isEdit && hasSsn && (
            <label className="flex items-center gap-2 self-center pt-4 text-sm text-slate-700">
              <input type="checkbox" name="ssnRemove" defaultChecked={values.ssnRemove === "on"} className="size-4 accent-teal-700" />
              Remove the SSN on file
            </label>
          )}
          {isEdit && (
            <label className="flex items-center gap-2 self-center pt-4 text-sm text-slate-700">
              <input type="checkbox" name="isActive" defaultChecked={values.isActive === "on"} className="size-4 accent-teal-700" />
              Active patient
            </label>
          )}
        </div>
      </FormSection>

      <FormSection title="Contact & US Address">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <TextField name="phoneMobile" label="Mobile phone" type="tel" placeholder="(972) 555-0100" {...field} />
          <TextField name="phoneHome" label="Home phone" type="tel" {...field} />
          <TextField name="email" label="Email" type="email" autoComplete="off" {...field} />
          <SelectField
            name="preferredContactMethod"
            label="Preferred contact method"
            placeholder="No preference"
            options={options(CONTACT_METHOD_LABELS)}
            {...field}
          />
          <TextField name="addressLine1" label="Street address" className="sm:col-span-2" autoComplete="off" {...field} />
          <TextField name="addressLine2" label="Apartment, suite, etc." className="sm:col-span-2" autoComplete="off" {...field} />
          <TextField name="city" label="City" autoComplete="off" {...field} />
          <SelectField
            name="state"
            label="State"
            placeholder="Choose…"
            options={US_STATES.map((code) => ({ value: code, label: code }))}
            {...field}
          />
          <TextField name="postalCode" label="ZIP code" inputMode="numeric" maxLength={10} {...field} />
          <SelectField
            name="primaryProviderId"
            label="Primary provider"
            placeholder="Not assigned"
            options={providers.map(({ id, name }) => ({ value: id, label: name }))}
            {...field}
          />
        </div>
      </FormSection>

      <div className="grid gap-5 lg:grid-cols-2">
        <FormSection title="Emergency Contact">
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField name="emergencyContactName" label="Name" className="sm:col-span-2" autoComplete="off" {...field} />
            <TextField name="emergencyContactRelationship" label="Relationship" placeholder="e.g. Spouse" {...field} />
            <TextField name="emergencyContactPhone" label="Phone" type="tel" {...field} />
          </div>
        </FormSection>

        <FormSection title="Preferred Pharmacy">
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField name="preferredPharmacyName" label="Pharmacy name" className="sm:col-span-2" {...field} />
            <TextField name="preferredPharmacyNcpdpId" label="NCPDP ID" inputMode="numeric" maxLength={7} {...field} />
            <TextField name="preferredPharmacyPhone" label="Phone" type="tel" {...field} />
            <TextField name="preferredPharmacyAddress" label="Address" className="sm:col-span-2" {...field} />
          </div>
        </FormSection>
      </div>

      <FormSection title="Primary Insurance" description="Choose Self-Pay if the patient has no coverage.">
        <InsuranceFields priority="PRIMARY" allowSelfPay onCoverageTypeChange={setPrimaryType} {...field} />
      </FormSection>

      {primaryType !== "SELF_PAY" && (
        <FormSection
          title="Secondary Insurance"
          description={hasSecondary ? undefined : "Optional. Add it if the patient has a second policy."}
          action={
            <button
              type="button"
              onClick={() => setHasSecondary(!hasSecondary)}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              {hasSecondary ? "Remove secondary" : "+ Add secondary"}
            </button>
          }
        >
          {hasSecondary && (
            <>
              <input type="hidden" name="SECONDARY.enabled" value="on" />
              <InsuranceFields priority="SECONDARY" allowSelfPay={false} {...field} />
            </>
          )}
        </FormSection>
      )}
    </>
  );
}
