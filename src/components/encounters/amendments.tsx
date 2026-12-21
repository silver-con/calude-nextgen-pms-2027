"use client";

import { useState } from "react";
import { addAmendmentAction } from "@/app/(app)/patients/[patientId]/encounters/actions";
import { formatDateTime } from "@/src/lib/clinical-format";
import { type EncounterDetail, MAX_SOAP_LENGTH } from "@/src/lib/encounter-format";
import { AddButton, ClinicalCard, EmptyState, InlineForm, Input } from "../clinical/ui";
import { INPUT_CLASS } from "../form-fields";

/** Addenda below a signed note. The signed text itself never changes. */
export function Amendments({
  patientId,
  encounter,
  canEdit,
  timeZone,
  onSaved,
}: {
  patientId: string;
  encounter: EncounterDetail;
  canEdit: boolean;
  timeZone: string;
  onSaved: (encounter: EncounterDetail, notice?: string) => void;
}) {
  const [adding, setAdding] = useState(false);
  return (
    <ClinicalCard
      title="Amendments"
      subtitle="Added after signing. The original note stays as signed."
      action={canEdit && !adding && <AddButton onClick={() => setAdding(true)}>Add Amendment</AddButton>}
    >
      {adding && (
        <InlineForm<EncounterDetail>
          id={`amend-${encounter.id}`}
          title="Add amendment"
          submitLabel="Save amendment"
          action={(formData) => addAmendmentAction(patientId, encounter.id, formData)}
          onSaved={(saved, notice) => {
            setAdding(false);
            onSaved(saved, notice);
          }}
          onCancel={() => setAdding(false)}
        >
          {({ form, values, errors }) => (
            <div className="space-y-3">
              <Input
                name="reason"
                label="Reason for amendment"
                required
                maxLength={500}
                form={form}
                values={values}
                errors={errors}
              />
              <div>
                <label htmlFor={`${form}-amendmentText`} className="text-xs font-medium text-slate-700">
                  Amendment<span className="text-red-600"> *</span>
                </label>
                <textarea
                  id={`${form}-amendmentText`}
                  name="amendmentText"
                  rows={5}
                  maxLength={MAX_SOAP_LENGTH}
                  defaultValue={values.amendmentText ?? ""}
                  aria-required
                  aria-invalid={errors.amendmentText ? true : undefined}
                  className={`${INPUT_CLASS} leading-relaxed`}
                />
                {errors.amendmentText && <p className="mt-1 text-xs text-red-700">{errors.amendmentText}</p>}
              </div>
              <p className="text-xs text-slate-600">Amendments can&rsquo;t be edited or removed once saved.</p>
            </div>
          )}
        </InlineForm>
      )}
      {encounter.amendments.length === 0 && !adding && <EmptyState>No amendments.</EmptyState>}
      <ol className="space-y-4">
        {encounter.amendments.map(({ id, reason, amendmentText, amendedBy, createdAt }) => (
          <li key={id} className="border-l-4 border-blue-300 pl-4 text-sm">
            <p className="text-xs text-slate-600">
              {formatDateTime(createdAt, timeZone)} · {amendedBy}
            </p>
            <p className="mt-0.5 font-medium text-slate-900">Reason: {reason}</p>
            <p className="mt-1 leading-relaxed break-words whitespace-pre-wrap text-slate-900">{amendmentText}</p>
          </li>
        ))}
      </ol>
    </ClinicalCard>
  );
}
