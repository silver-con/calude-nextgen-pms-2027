"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createStaffAction } from "@/app/(app)/admin/staff/actions";
import type { LocationChoice } from "@/src/lib/staff-input";
import { ClinicalCard, Input, Notice, Select } from "../clinical/ui";
import { SaveButton } from "../locations/save-button";
import { useFormSave } from "../locations/use-form-save";
import { LocationPicker } from "./location-picker";

const ALL_LOCATIONS: LocationChoice = { all: true, assigned: [], defaultId: null };

export function NewStaffForm({
  roles,
  locations,
}: {
  roles: { id: string; name: string }[];
  locations: { id: string; name: string; isActive: boolean }[];
}) {
  const router = useRouter();
  // Next.js keeps this page alive after leaving; a new key empties the form.
  const [round, setRound] = useState(0);
  const [choice, setChoice] = useState(ALL_LOCATIONS);
  const { errors, pending, onSubmit } = useFormSave(
    (formData) => createStaffAction(formData, choice),
    (id) => {
      setRound((current) => current + 1);
      setChoice(ALL_LOCATIONS);
      router.push(`/admin/staff?created=${id}`);
    },
  );
  const field = { form: "new-staff", values: {}, errors, required: true };

  return (
    <form key={round} noValidate onSubmit={onSubmit} aria-label="New staff member" className="space-y-5">
      {errors.form && <Notice tone="error">{errors.form}</Notice>}
      <ClinicalCard title="Staff Details" subtitle="No invitation email is sent yet.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Input {...field} name="firstName" label="First name" maxLength={100} autoComplete="off" />
          <Input {...field} name="lastName" label="Last name" maxLength={100} autoComplete="off" />
          <Input {...field} name="email" label="Work email" type="email" maxLength={254} autoComplete="off" />
          <Select
            {...field}
            name="roleId"
            label="Base role"
            placeholder="Choose…"
            options={Object.fromEntries(roles.map(({ id, name }) => [id, name]))}
          />
        </div>
      </ClinicalCard>
      <ClinicalCard
        title="Initial Location Access"
        subtitle="Limits which locations this person sees and books on the Schedule."
      >
        {errors.locations && <Notice tone="error">{errors.locations}</Notice>}
        <LocationPicker id="new-staff" locations={locations} value={choice} onChange={setChoice} />
      </ClinicalCard>
      <div className="flex items-center justify-end gap-3">
        <Link href="/admin/staff" className="rounded-md px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100">
          Cancel
        </Link>
        <SaveButton pending={pending}>Add Staff Member</SaveButton>
      </div>
    </form>
  );
}
