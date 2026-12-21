"use client";

import { useState, useTransition } from "react";
import { updateOperatorAction } from "@/app/(app)/platform-admin/team/actions";
import type { ActionResult, ClinicalErrors } from "@/src/lib/clinical-format";
import type { OperatorDetails, OperatorRole } from "@/src/lib/platform-team";
import { ConfirmDialog } from "../billing/confirm-dialog";
import { ClinicalCard, Input, Notice, Select } from "../clinical/ui";
import { SaveButton } from "../locations/save-button";

/** An operator's name, role and status. Read-only unless `canEdit`. */
export function OperatorDetailsCard({
  operator,
  roles,
  canEdit,
}: {
  operator: OperatorDetails;
  roles: OperatorRole[];
  canEdit: boolean;
}) {
  const { id, firstName, lastName, email, roleId, roleName, isActive, isSelf, updatedAt } = operator;
  const [errors, setErrors] = useState<ClinicalErrors>({});
  const [saved, setSaved] = useState(false);
  const [deactivating, setDeactivating] = useState<FormData | null>(null);
  const [pending, startTransition] = useTransition();
  const field = { form: `operator-${id}`, values: {}, errors, required: true };
  const status = isActive ? "Active" : "Deactivated";

  function save(formData: FormData) {
    setSaved(false);
    startTransition(async () => {
      let result: ActionResult<null>;
      try {
        result = await updateOperatorAction(id, updatedAt, formData);
      } catch {
        result = { ok: false, errors: { form: "Couldn't reach the server. Check your connection and try again." } };
      }
      setErrors(result.ok ? {} : result.errors);
      setSaved(result.ok);
    });
  }

  if (!canEdit) {
    return (
      <ClinicalCard title="Operator Details" subtitle="Only a Platform Super-Admin can change these.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Fixed label="First name">{firstName}</Fixed>
          <Fixed label="Last name">{lastName}</Fixed>
          <Fixed label="Work email" className="sm:col-span-2">
            {email}
          </Fixed>
          <Fixed label="Role / title">{roleName}</Fixed>
          <Fixed label="Status">{status}</Fixed>
        </div>
      </ClinicalCard>
    );
  }

  return (
    <ClinicalCard title="Operator Details">
      <form
        noValidate
        aria-label="Operator details"
        onSubmit={(event) => {
          event.preventDefault();
          if (pending) return;
          const formData = new FormData(event.currentTarget);
          if (isActive && formData.get("status") === "deactivated") setDeactivating(formData);
          else save(formData);
        }}
      >
        {errors.form && <Notice tone="error">{errors.form}</Notice>}
        {saved && <Notice tone="info">Operator details saved.</Notice>}
        {/* Starts over from the saved values when they change. */}
        <div key={[firstName, lastName, roleId, isActive].join("|")} className="grid gap-4 sm:grid-cols-2">
          <Input {...field} name="firstName" label="First name" defaultValue={firstName} maxLength={100} autoComplete="off" />
          <Input {...field} name="lastName" label="Last name" defaultValue={lastName} maxLength={100} autoComplete="off" />
          <Fixed label="Work email" className="sm:col-span-2">
            {email}
          </Fixed>
          {isSelf ? (
            <>
              <input type="hidden" name="roleId" value={roleId} />
              <input type="hidden" name="status" value="active" />
              <Fixed label="Role / title">{roleName}</Fixed>
              <Fixed label="Status">{status}</Fixed>
              <p className="text-xs text-slate-500 sm:col-span-2">
                This is your account. Another Super-Admin must change your role or status.
              </p>
            </>
          ) : (
            <>
              <Select
                {...field}
                name="roleId"
                label="Role / title"
                options={Object.fromEntries(roles.map((role) => [role.id, role.name]))}
                defaultValue={roleId}
              />
              <Select
                {...field}
                name="status"
                label="Status"
                options={{ active: "Active", deactivated: "Deactivated" }}
                defaultValue={isActive ? "active" : "deactivated"}
              />
            </>
          )}
        </div>
        <div className="mt-4 flex justify-end">
          <SaveButton pending={pending}>Save Details</SaveButton>
        </div>
      </form>
      {deactivating && (
        <ConfirmDialog
          title={`Deactivate ${firstName} ${lastName}?`}
          confirmLabel="Deactivate"
          onClose={() => setDeactivating(null)}
          onConfirm={() => {
            setDeactivating(null);
            save(deactivating);
          }}
        >
          <p>They lose access right away. Their account and activity history are kept, and you can activate them again.</p>
        </ConfirmDialog>
      )}
    </ClinicalCard>
  );
}

function Fixed({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={className}>
      <p className="text-xs font-medium text-slate-700">{label}</p>
      <p className="mt-1 py-1.5 text-sm break-words text-slate-900">{children}</p>
    </div>
  );
}
