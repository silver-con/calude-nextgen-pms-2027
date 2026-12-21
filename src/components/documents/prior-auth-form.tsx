"use client";

import { useState } from "react";
import type { ActionResult } from "@/src/lib/clinical-format";
import type { PriorAuthItem, PriorAuthOptions } from "@/src/lib/document-format";
import { InlineForm, Input, Select } from "../clinical/ui";
import { Icd10Picker } from "../labs/icd10-picker";
import { NotesField } from "./notes-field";

const OTHER = "other";

/** A new request, or edits to a draft. */
export function PriorAuthForm({
  auth,
  options,
  action,
  onSaved,
  onDirty,
  onCancel,
}: {
  auth: PriorAuthItem | null;
  options: PriorAuthOptions;
  action: (form: FormData) => Promise<ActionResult<PriorAuthItem>>;
  onSaved: (auth: PriorAuthItem) => void;
  onDirty: () => void;
  onCancel: () => void;
}) {
  const [codes, setCodes] = useState(auth ? auth.icd10Codes.split(", ") : []);
  // The policy or provider on a draft may no longer be on the lists.
  const policies: Record<string, string> = Object.fromEntries(options.policies.map(({ id, label }) => [id, label]));
  if (auth?.patientInsuranceId) policies[auth.patientInsuranceId] ??= auth.payerName;
  policies[OTHER] = "Other payer (type the name)";
  const providers = Object.fromEntries(options.providers.map(({ id, name }) => [id, name]));
  if (auth) providers[auth.orderingProvider.id] ??= auth.orderingProvider.name;
  const [policy, setPolicy] = useState(auth ? (auth.patientInsuranceId ?? OTHER) : (options.policies[0]?.id ?? OTHER));
  const id = auth ? `auth-${auth.id}` : "auth-new";

  return (
    <InlineForm
      id={id}
      title={auth ? "Edit draft request" : "New prior authorization"}
      submitLabel="Save Draft"
      action={action}
      onSaved={onSaved}
      onCancel={onCancel}
    >
      {(field) => (
        <div className="grid gap-3 sm:grid-cols-2">
          <Input
            {...field}
            name="serviceDescription"
            label="Service"
            placeholder="MRI Lumbar Spine w/o Contrast"
            defaultValue={auth?.serviceDescription}
            maxLength={300}
            required
            className="sm:col-span-2"
          />
          <Select {...field} name="patientInsuranceId" label="Payer" options={policies} defaultValue={policy} onChange={setPolicy} required />
          <Select
            {...field}
            name="orderingProviderId"
            label="Ordering provider"
            placeholder="Choose…"
            options={providers}
            defaultValue={auth?.orderingProvider.id ?? options.defaultProviderId}
            required
          />
          {policy === OTHER && (
            <Input
              {...field}
              name="payerName"
              label="Payer name"
              defaultValue={auth && !auth.patientInsuranceId ? auth.payerName : ""}
              maxLength={200}
              required
            />
          )}
          <Input
            {...field}
            name="cptCodes"
            label="CPT / HCPCS codes (blank for pharmacy drugs)"
            placeholder="72148, 97110"
            defaultValue={auth?.cptCodes ?? ""}
            maxLength={150}
          />
          <div className="sm:col-span-2">
            <Icd10Picker
              id={`${id}-icd10`}
              label="this request"
              codes={codes}
              suggestions={options.suggestions}
              error={field.errors.icd10Codes}
              onChange={(next) => {
                setCodes(next);
                onDirty();
              }}
            />
            {codes.map((code) => (
              <input key={code} type="hidden" name="icd10Codes" value={code} />
            ))}
          </div>
          <NotesField {...field} label="Notes" defaultValue={auth?.notes} className="sm:col-span-2" />
        </div>
      )}
    </InlineForm>
  );
}
