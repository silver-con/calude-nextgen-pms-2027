"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClinicAction } from "@/app/(app)/platform-admin/actions";
import { TIME_ZONES } from "@/src/lib/location-format";
import { US_STATES } from "@/src/lib/patient-format";
import { ClinicalCard, Input, Notice, Select } from "../clinical/ui";
import { SaveButton } from "../locations/save-button";
import { useFormSave } from "../locations/use-form-save";

export function NewClinicForm() {
  const router = useRouter();
  // Next.js keeps this page alive after leaving; a new key empties the form.
  const [round, setRound] = useState(0);
  const { errors, pending, onSubmit } = useFormSave(createClinicAction, (id) => {
    setRound((current) => current + 1);
    router.push(`/platform-admin?created=${id}`);
  });
  const field = { form: "new-clinic", values: {}, errors, required: true, autoComplete: "off" };
  const select = { form: "new-clinic", values: {}, errors, required: true };

  return (
    <form key={round} noValidate onSubmit={onSubmit} aria-label="New clinic" className="space-y-5">
      {errors.form && <Notice tone="error">{errors.form}</Notice>}
      <ClinicalCard title="Clinic Details">
        <div className="grid gap-4 sm:grid-cols-6">
          <Input {...field} name="name" label="Organization name" maxLength={200} className="sm:col-span-4" />
          <Select
            {...select}
            name="timezone"
            label="Time zone"
            options={TIME_ZONES}
            defaultValue="America/Chicago"
            className="sm:col-span-2"
          />
          <Input {...field} name="npi" label="Type 2 NPI" inputMode="numeric" maxLength={10} className="sm:col-span-3" />
          <Input
            {...field}
            name="taxId"
            label="Tax ID (EIN)"
            inputMode="numeric"
            maxLength={10}
            placeholder="12-3456789"
            className="sm:col-span-3"
          />
        </div>
      </ClinicalCard>
      <ClinicalCard title="First Location" subtitle="Open Monday to Friday, 08:00 to 18:00. The clinic can change this later in Locations.">
        <div className="grid gap-4 sm:grid-cols-6">
          <Input {...field} name="locationName" label="Location name" maxLength={200} className="sm:col-span-6" />
          <Input {...field} name="addressLine1" label="Street address" maxLength={200} className="sm:col-span-4" />
          <Input
            {...field}
            name="addressLine2"
            label="Suite or unit"
            required={false}
            maxLength={200}
            className="sm:col-span-2"
          />
          <Input {...field} name="city" label="City" maxLength={100} className="sm:col-span-2" />
          <Select
            {...select}
            name="state"
            label="State"
            placeholder="Choose…"
            options={Object.fromEntries(US_STATES.map((state) => [state, state]))}
            className="sm:col-span-2"
          />
          <Input {...field} name="postalCode" label="ZIP code" maxLength={10} className="sm:col-span-2" />
        </div>
      </ClinicalCard>
      <ClinicalCard title="First Clinic Admin" subtitle="Gets full access to the new clinic. No invitation email is sent yet.">
        <div className="grid gap-4 sm:grid-cols-6">
          <Input {...field} name="firstName" label="First name" maxLength={100} className="sm:col-span-3" />
          <Input {...field} name="lastName" label="Last name" maxLength={100} className="sm:col-span-3" />
          <Input {...field} name="email" label="Email" type="email" maxLength={254} className="sm:col-span-6" />
        </div>
      </ClinicalCard>
      <div className="flex items-center justify-end gap-3">
        <Link href="/platform-admin" className="rounded-md px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100">
          Cancel
        </Link>
        <SaveButton pending={pending}>Create Clinic</SaveButton>
      </div>
    </form>
  );
}
