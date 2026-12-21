"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createOperatorAction } from "@/app/(app)/platform-admin/team/actions";
import type { OperatorRole } from "@/src/lib/platform-team";
import { ClinicalCard, Input, Notice, Select } from "../clinical/ui";
import { SaveButton } from "../locations/save-button";
import { useFormSave } from "../locations/use-form-save";

export function NewOperatorForm({ roles }: { roles: OperatorRole[] }) {
  const router = useRouter();
  // Next.js keeps this page alive after leaving; a new key empties the form.
  const [round, setRound] = useState(0);
  const { errors, pending, onSubmit } = useFormSave(createOperatorAction, (id) => {
    setRound((current) => current + 1);
    router.push(`/platform-admin/team?created=${id}`);
  });
  const field = { form: "new-operator", values: {}, errors, required: true };

  return (
    <form key={round} noValidate onSubmit={onSubmit} aria-label="New platform operator" className="space-y-5">
      {errors.form && <Notice tone="error">{errors.form}</Notice>}
      <ClinicalCard title="Operator Details" subtitle="No invitation email is sent yet.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Input {...field} name="firstName" label="First name" maxLength={100} autoComplete="off" />
          <Input {...field} name="lastName" label="Last name" maxLength={100} autoComplete="off" />
          <Input {...field} name="email" label="Work email" type="email" maxLength={254} autoComplete="off" />
          <Select
            {...field}
            name="roleId"
            label="Role / title"
            placeholder="Choose…"
            options={Object.fromEntries(roles.map(({ id, name }) => [id, name]))}
          />
        </div>
      </ClinicalCard>
      <div className="flex items-center justify-end gap-3">
        <Link
          href="/platform-admin/team"
          className="rounded-md px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
        >
          Cancel
        </Link>
        <SaveButton pending={pending}>Add Platform Operator</SaveButton>
      </div>
    </form>
  );
}
