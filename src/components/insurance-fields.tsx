"use client";

import { useState } from "react";
import type { CoverageType } from "@/app/generated/prisma/enums";
import { COVERAGE_LABELS, COVERAGE_SETUP, RELATIONSHIP_LABELS } from "@/src/lib/patient-format";
import type { EditablePriority, FieldErrors, FormValues } from "@/src/lib/patient-input";
import { SelectField, TextField } from "./form-fields";

const COVERAGE_OPTIONS = Object.entries(COVERAGE_LABELS).map(([value, label]) => ({ value, label }));
const RELATIONSHIP_OPTIONS = Object.entries(RELATIONSHIP_LABELS).map(([value, label]) => ({ value, label }));

/** The fields for one policy. They change with the coverage type. */
export function InsuranceFields({
  priority,
  values,
  errors,
  allowSelfPay,
  onCoverageTypeChange,
}: {
  priority: EditablePriority;
  values: FormValues;
  errors: FieldErrors;
  allowSelfPay: boolean;
  onCoverageTypeChange?: (coverageType: string) => void;
}) {
  const name = (field: string) => `${priority}.${field}`;
  const initialType = values[name("coverageType")] ?? "";
  const [coverageType, setCoverageType] = useState(initialType);
  const setup = Object.hasOwn(COVERAGE_SETUP, coverageType) ? COVERAGE_SETUP[coverageType as CoverageType] : null;
  // Switching type starts the policy fields over; switching back restores what was there.
  const fieldValues = coverageType === initialType ? values : {};
  const [relationship, setRelationship] = useState(fieldValues[name("relationshipToPatient")] || "SELF");

  return (
    <div className="space-y-4">
      <SelectField
        name={name("coverageType")}
        label="Coverage type"
        required
        values={values}
        errors={errors}
        placeholder="Choose a coverage type…"
        options={allowSelfPay ? COVERAGE_OPTIONS : COVERAGE_OPTIONS.filter((option) => option.value !== "SELF_PAY")}
        onChange={(value) => {
          setCoverageType(value);
          onCoverageTypeChange?.(value);
          setRelationship(value === initialType ? values[name("relationshipToPatient")] || "SELF" : "SELF");
        }}
        className="max-w-xs"
      />

      {setup && coverageType === "SELF_PAY" && (
        <p className="rounded-md bg-slate-50 px-3 py-2 text-sm text-slate-600">
          The patient pays for visits themselves. No policy details are needed.
        </p>
      )}

      {setup && coverageType !== "SELF_PAY" && (
        <div key={coverageType} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Object.entries(setup.fields).map(([field, config]) => (
            <TextField
              key={field}
              name={name(field)}
              label={config.label}
              required={config.required}
              placeholder={config.placeholder}
              values={fieldValues}
              errors={errors}
              defaultValue={field === "payerName" ? setup.defaultPayerName : undefined}
              autoComplete="off"
            />
          ))}
          {Object.entries(setup.dates).map(([field, config]) => (
            <TextField
              key={field}
              type="date"
              name={name(field)}
              label={config.label}
              required={config.required}
              values={fieldValues}
              errors={errors}
            />
          ))}

          {setup.holder === "employer" && (
            <TextField
              name={name("policyHolderName")}
              label="Employer"
              required
              values={fieldValues}
              errors={errors}
              className="sm:col-span-2"
            />
          )}

          {setup.holder === "choose" && (
            <>
              <SelectField
                name={name("relationshipToPatient")}
                label="Patient's relationship to policyholder"
                values={{ [name("relationshipToPatient")]: relationship }}
                errors={errors}
                options={RELATIONSHIP_OPTIONS}
                onChange={setRelationship}
              />
              {relationship !== "SELF" && (
                <>
                  <TextField
                    name={name("policyHolderName")}
                    label="Policyholder name"
                    required
                    values={fieldValues}
                    errors={errors}
                  />
                  <TextField
                    type="date"
                    name={name("policyHolderDob")}
                    label="Policyholder date of birth"
                    required={coverageType === "COMMERCIAL"}
                    values={fieldValues}
                    errors={errors}
                  />
                </>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
