"use client";

import { useRouter } from "next/navigation";
import { useLayoutEffect, useState } from "react";
import { createEncounterAction } from "@/app/(app)/patients/[patientId]/encounters/actions";
import { type Option, VISIT_TYPE_LABELS } from "@/src/lib/encounter-format";
import { InlineForm, Input, Select } from "../clinical/ui";

const toOptions = (items: Option[]) => Object.fromEntries(items.map(({ id, name }) => [id, name]));

/** The list heading, with a form that starts a draft and opens it. */
export function NewVisitForm({
  patientId,
  visitCount,
  canEdit,
  providers,
  locations,
  defaults,
}: {
  patientId: string;
  visitCount: number;
  canEdit: boolean;
  providers: Option[];
  locations: Option[];
  defaults: { encounterDate: string; providerId: string; locationId: string };
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  // Next.js keeps hidden pages alive; close the form so it doesn't reappear.
  useLayoutEffect(() => () => setOpen(false), []);

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-slate-900">Visits ({visitCount})</h2>
        {canEdit && !open && (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="rounded-md bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800"
          >
            + New Visit / SOAP Note
          </button>
        )}
      </div>
      {open && (
        <InlineForm<string>
          id="new-visit"
          title="New visit"
          submitLabel="Start note"
          action={(formData) => createEncounterAction(patientId, formData)}
          onSaved={(encounterId) => router.push(`/patients/${patientId}/encounters/${encounterId}`)}
          onCancel={() => setOpen(false)}
        >
          {(field) => (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Input
                name="encounterDate"
                label="Visit date and time"
                type="datetime-local"
                required
                defaultValue={defaults.encounterDate}
                {...field}
              />
              <Select
                name="locationId"
                label="Facility"
                required
                options={toOptions(locations)}
                placeholder="Choose…"
                defaultValue={defaults.locationId}
                {...field}
              />
              <Select
                name="providerId"
                label="Provider"
                required
                options={toOptions(providers)}
                placeholder="Choose…"
                defaultValue={defaults.providerId}
                {...field}
              />
              <Select
                name="visitType"
                label="Visit type"
                required
                options={VISIT_TYPE_LABELS}
                placeholder="Choose…"
                {...field}
              />
              <Input
                name="chiefComplaint"
                label="Chief complaint"
                maxLength={500}
                className="sm:col-span-2 lg:col-span-4"
                {...field}
              />
            </div>
          )}
        </InlineForm>
      )}
    </>
  );
}
