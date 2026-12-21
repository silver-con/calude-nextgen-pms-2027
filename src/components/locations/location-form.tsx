"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createLocationAction, updateLocationAction } from "@/app/(app)/admin/locations/actions";
import type { ClinicalErrors } from "@/src/lib/clinical-format";
import {
  DEFAULT_HOURS,
  LOCATION_TYPE_LABELS,
  type LocationDetail,
  type LocationFields,
  TIME_ZONES,
  timeZoneLabel,
} from "@/src/lib/location-format";
import { US_STATES } from "@/src/lib/patient-format";
import { ClinicalCard, Input, Notice, Select } from "../clinical/ui";
import { HoursGrid } from "./hours-editor";
import { SaveButton } from "./save-button";
import { useFormSave } from "./use-form-save";

function LocationFieldset({
  form,
  location,
  defaultTimeZone,
  errors,
}: {
  form: string;
  location?: LocationFields;
  defaultTimeZone: string;
  errors: ClinicalErrors;
}) {
  const field = { form, values: {}, errors };
  const zones = { ...TIME_ZONES, ...(location?.timezone ? { [location.timezone]: timeZoneLabel(location.timezone) } : {}) };
  return (
    <div className="grid gap-4 sm:grid-cols-6">
      <Input {...field} name="name" label="Name" required maxLength={200} defaultValue={location?.name} className="sm:col-span-4" />
      <Select
        {...field}
        name="type"
        label="Type"
        required
        options={LOCATION_TYPE_LABELS}
        defaultValue={location?.type ?? "PHYSICAL"}
        className="sm:col-span-2"
      />
      <Input
        {...field}
        name="addressLine1"
        label="Street address"
        maxLength={200}
        defaultValue={location?.addressLine1 ?? ""}
        className="sm:col-span-4"
      />
      <Input
        {...field}
        name="addressLine2"
        label="Suite or unit"
        maxLength={200}
        defaultValue={location?.addressLine2 ?? ""}
        className="sm:col-span-2"
      />
      <Input {...field} name="city" label="City" maxLength={100} defaultValue={location?.city ?? ""} className="sm:col-span-2" />
      <Select
        {...field}
        name="state"
        label="State"
        placeholder="Choose…"
        options={Object.fromEntries(US_STATES.map((state) => [state, state]))}
        defaultValue={location?.state ?? ""}
        className="sm:col-span-2"
      />
      <Input
        {...field}
        name="postalCode"
        label="ZIP code"
        maxLength={10}
        defaultValue={location?.postalCode ?? ""}
        className="sm:col-span-2"
      />
      <Input {...field} name="phone" label="Phone" type="tel" maxLength={20} defaultValue={location?.phone ?? ""} className="sm:col-span-2" />
      <Input
        {...field}
        name="npi"
        label="NPI (optional)"
        inputMode="numeric"
        maxLength={10}
        defaultValue={location?.npi ?? ""}
        className="sm:col-span-2"
      />
      <Select
        {...field}
        name="timezone"
        label="Time zone"
        placeholder={`Clinic default (${timeZoneLabel(defaultTimeZone)})`}
        options={zones}
        defaultValue={location?.timezone ?? ""}
        className="sm:col-span-2"
      />
      <div className="sm:col-span-6">
        <label className="flex items-center gap-2 text-sm text-slate-900">
          <input
            type="checkbox"
            name="isActive"
            value="yes"
            defaultChecked={location?.isActive ?? true}
            aria-describedby={errors.isActive ? `${form}-isActive-error` : undefined}
            className="size-4 accent-teal-700"
          />
          Active <span className="text-slate-500">(can be booked on the schedule)</span>
        </label>
        {errors.isActive && (
          <p id={`${form}-isActive-error`} className="mt-1 text-xs text-red-700">
            {errors.isActive}
          </p>
        )}
      </div>
    </div>
  );
}

export function EditLocationForm({ location, defaultTimeZone }: { location: LocationDetail; defaultTimeZone: string }) {
  const { id, updatedAt } = location;
  const { errors, notice, pending, onSubmit } = useFormSave((formData) => updateLocationAction(id, updatedAt, formData));
  return (
    <ClinicalCard title="Details">
      <form noValidate onSubmit={onSubmit} aria-label="Location details">
        {errors.form && <Notice tone="error">{errors.form}</Notice>}
        {notice && <Notice tone="info">{notice}</Notice>}
        {/* Starts over from the saved details after each save. */}
        <LocationFieldset
          key={updatedAt}
          form={`location-${id}`}
          location={location}
          defaultTimeZone={defaultTimeZone}
          errors={errors}
        />
        <div className="mt-4 flex justify-end">
          <SaveButton pending={pending}>Save Details</SaveButton>
        </div>
      </form>
    </ClinicalCard>
  );
}

export function NewLocationForm({ defaultTimeZone }: { defaultTimeZone: string }) {
  const router = useRouter();
  // Next.js keeps this page alive after leaving; a new key empties the form.
  const [round, setRound] = useState(0);
  const { errors, pending, onSubmit } = useFormSave(createLocationAction, (id) => {
    setRound((current) => current + 1);
    router.push(`/admin/locations/${id}`);
  });
  return (
    <form key={round} noValidate onSubmit={onSubmit} aria-label="Add location" className="space-y-5">
      {errors.form && <Notice tone="error">{errors.form}</Notice>}
      <ClinicalCard title="Details">
        <LocationFieldset form="new-location" defaultTimeZone={defaultTimeZone} errors={errors} />
      </ClinicalCard>
      <ClinicalCard title="Weekly Operating Hours" subtitle="Provider shifts can be added after saving.">
        <HoursGrid initial={DEFAULT_HOURS} errors={errors} form="new-location" />
      </ClinicalCard>
      <div className="flex justify-end">
        <SaveButton pending={pending}>Add Location</SaveButton>
      </div>
    </form>
  );
}
