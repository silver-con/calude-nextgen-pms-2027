"use client";

import type { ClinicalErrors } from "@/src/lib/clinical-format";
import { MAX_SOAP_LENGTH, SOAP_FIELDS, SOAP_LABELS, type SoapField } from "@/src/lib/encounter-format";
import { ClinicalCard } from "../clinical/ui";
import { INPUT_CLASS } from "../form-fields";

const HINTS: Record<SoapField, string> = {
  subjective: "History in the patient's words, symptoms, review of systems",
  objective: "Exam findings, measurements and results",
  assessment: "Clinical impression for each problem",
  plan: "Treatment, orders, education and follow-up",
};

export function SoapSections({
  idPrefix,
  values,
  errors,
  onChange,
}: {
  idPrefix: string;
  values: Record<SoapField, string>;
  errors: ClinicalErrors;
  onChange: (field: SoapField, value: string) => void;
}) {
  return SOAP_FIELDS.map((field) => (
    <ClinicalCard key={field} title={SOAP_LABELS[field]} subtitle={HINTS[field]}>
      <textarea
        id={`${idPrefix}-${field}`}
        aria-label={SOAP_LABELS[field]}
        value={values[field]}
        onChange={(event) => onChange(field, event.target.value)}
        maxLength={MAX_SOAP_LENGTH}
        rows={7}
        aria-invalid={errors[field] ? true : undefined}
        className={`${INPUT_CLASS} field-sizing-content min-h-40 leading-relaxed`}
      />
      {errors[field] && <p className="mt-1 text-xs text-red-700">{errors[field]}</p>}
    </ClinicalCard>
  ));
}
