"use client";

import { useState, useTransition } from "react";
import { updateStaffAction } from "@/app/(app)/admin/staff/actions";
import type { ActionResult, ClinicalErrors } from "@/src/lib/clinical-format";
import type { StaffChangeImpact, StaffDetails, StaffSaveResult } from "@/src/lib/staff-members";
import { ConfirmDialog } from "../billing/confirm-dialog";
import { ClinicalCard, Input, Notice, Select } from "../clinical/ui";
import { SaveButton } from "../locations/save-button";

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;

/** A staff member's name, base role and status. Bigger changes ask for a confirmation first. */
export function StaffDetailsCard({ staff }: { staff: StaffDetails }) {
  const { id, firstName, lastName, email, roleId, roleName, isActive, isSelf, updatedAt, roles } = staff;
  const [errors, setErrors] = useState<ClinicalErrors>({});
  const [saved, setSaved] = useState(false);
  const [asking, setAsking] = useState<{ formData: FormData; impact: StaffChangeImpact } | null>(null);
  const [pending, startTransition] = useTransition();
  const form = `staff-${id}`;
  const field = { form, values: {}, errors, required: true };

  function save(formData: FormData, confirmed: string | null) {
    setSaved(false);
    startTransition(async () => {
      let result: ActionResult<StaffSaveResult>;
      try {
        result = await updateStaffAction(id, updatedAt, confirmed, formData);
      } catch {
        result = { ok: false, errors: { form: "Couldn't reach the server. Check your connection and try again." } };
      }
      setErrors(result.ok ? {} : result.errors);
      setSaved(result.ok && result.data.saved);
      setAsking(result.ok && !result.data.saved ? { formData, impact: result.data.impact } : null);
    });
  }

  return (
    <ClinicalCard title="Staff Details">
      <form
        noValidate
        aria-label="Staff details"
        onSubmit={(event) => {
          event.preventDefault();
          if (!pending) save(new FormData(event.currentTarget), null);
        }}
      >
        {errors.form && <Notice tone="error">{errors.form}</Notice>}
        {saved && <Notice tone="info">Staff details saved.</Notice>}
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
              <Fixed label="Base role">{roleName}</Fixed>
              <Fixed label="Status">Active</Fixed>
              <p className="text-xs text-slate-500 sm:col-span-2">
                This is your account. Another admin must change your base role or status.
              </p>
            </>
          ) : (
            <>
              <Select
                {...field}
                name="roleId"
                label="Base role"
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
      {asking && (
        <ConfirmDialog
          title={
            asking.impact.deactivates
              ? `Deactivate ${firstName} ${lastName}?`
              : `Change ${firstName} ${lastName} to ${asking.impact.newRole}?`
          }
          confirmLabel={asking.impact.deactivates ? "Deactivate" : "Change Role"}
          onClose={() => setAsking(null)}
          onConfirm={() => {
            setAsking(null);
            save(asking.formData, JSON.stringify(asking.impact));
          }}
        >
          <Impact impact={asking.impact} />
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

function Impact({ impact }: { impact: StaffChangeImpact }) {
  const { deactivates, newRole, upcomingVisits, activeShifts, losesProvider, overridesKept, overridesRemoved } = impact;
  const booked = [
    upcomingVisits > 0 && plural(upcomingVisits, "upcoming visit"),
    activeShifts > 0 && plural(activeShifts, "weekly shift"),
  ].filter(Boolean);
  return (
    <ul className="list-disc space-y-1.5 pl-5">
      {deactivates && (
        <li>They lose access right away, and unsaved work is lost. Their records are kept, and you can activate them again.</li>
      )}
      {deactivates && newRole && <li>Their base role also changes to {newRole}.</li>}
      {booked.length > 0 && (
        <li>
          They have <strong>{booked.join(" and ")}</strong>. These stay as they are
          {losesProvider ? ", so reassign the visits and remove the shifts yourself." : "."}
        </li>
      )}
      {losesProvider && <li>They can no longer be chosen as a provider.</li>}
      {overridesKept > 0 && (
        <li>{plural(overridesKept, "permission override")} will be kept. Review the checkboxes below afterwards.</li>
      )}
      {overridesRemoved > 0 && (
        <li>{plural(overridesRemoved, "permission override")} will be removed, because the new role already covers it.</li>
      )}
    </ul>
  );
}
