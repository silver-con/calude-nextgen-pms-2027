"use client";

import Link from "next/link";
import { useLayoutEffect, useState } from "react";
import { addShiftAction, removeShiftAction, updateShiftAction } from "@/app/(app)/admin/locations/actions";
import type { Option } from "@/src/lib/encounter-format";
import { DAYS, formatRange, type LocationDetail, type ShiftItem } from "@/src/lib/location-format";
import { AddButton, ClinicalCard, EmptyState, InlineForm, Input, Notice, Select, SmallButton, useClinicalChange } from "../clinical/ui";

type Open = { kind: "add" } | { kind: "edit" | "remove"; id: string } | null;

/** Who works here each week, with add, edit and remove. */
export function ProviderShifts({ location, providers }: { location: LocationDetail; providers: Option[] }) {
  const { id: locationId, shifts } = location;
  const [open, setOpen] = useState<Open>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const { pending, message, run } = useClinicalChange<null>(() => setOpen(null));
  // Next.js keeps hidden pages alive; don't come back to a half-open form.
  useLayoutEffect(() => () => setOpen(null), []);

  function show(next: Open) {
    setOpen(next);
    setNotice(null);
  }
  function saved(_: null, text?: string) {
    setOpen(null);
    setNotice(text ?? null);
  }

  const byProvider = new Map<string, ShiftItem[]>();
  for (const shift of shifts) byProvider.set(shift.providerId, [...(byProvider.get(shift.providerId) ?? []), shift]);

  return (
    <ClinicalCard
      title="Provider Shifts at This Location"
      subtitle="Weekly hours. A provider can't be in two locations at once."
      action={
        location.isActive && open?.kind !== "add" ? (
          <AddButton onClick={() => show({ kind: "add" })}>Add Provider Shift</AddButton>
        ) : undefined
      }
    >
      {notice && <Notice tone="info">{notice}</Notice>}
      {!notice && message && <Notice tone={message.tone}>{message.text}</Notice>}
      {open?.kind === "add" && (
        <InlineForm
          id={`shift-new-${locationId}`}
          title="Add Provider Shift"
          submitLabel="Add Shift"
          action={(formData) => addShiftAction(locationId, formData)}
          onSaved={saved}
          onCancel={() => show(null)}
        >
          {(field) => (
            <div className="grid gap-3 sm:grid-cols-[1fr_9rem_9rem]">
              <Select
                {...field}
                name="providerId"
                label="Provider"
                required
                placeholder="Choose…"
                options={Object.fromEntries(providers.map(({ id, name }) => [id, name]))}
              />
              <Input {...field} name="start" label="Start time" required type="time" />
              <Input {...field} name="end" label="End time" required type="time" />
              <fieldset className="sm:col-span-3">
                <legend className="text-xs font-medium text-slate-700">
                  Days <span className="text-red-600">*</span>
                </legend>
                <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1.5">
                  {DAYS.map((name, day) => (
                    <label key={name} className="flex items-center gap-1.5 text-sm text-slate-900">
                      <input
                        type="checkbox"
                        name={`day-${day}`}
                        defaultChecked={field.values[`day-${day}`] !== undefined}
                        className="size-4 accent-teal-700"
                      />
                      {name.slice(0, 3)}
                    </label>
                  ))}
                </div>
                {field.errors.days && <p className="mt-1 text-xs text-red-700">{field.errors.days}</p>}
              </fieldset>
            </div>
          )}
        </InlineForm>
      )}

      {shifts.length === 0 ? (
        <EmptyState>No providers are scheduled here yet.</EmptyState>
      ) : (
        <div className="space-y-4">
          {[...byProvider].map(([providerId, own]) => (
            <section key={providerId} aria-label={own[0].provider}>
              <h3 className="text-sm font-semibold text-slate-900">{own[0].provider}</h3>
              <ul className="mt-1 divide-y divide-slate-100">
                {own.map((shift) => {
                  const day = DAYS[shift.dayOfWeek];
                  const label = `${own[0].provider}, ${day}`;
                  if (open?.kind === "edit" && open.id === shift.id) {
                    return (
                      <li key={shift.id} className="pt-2">
                        <InlineForm
                          id={`shift-${shift.id}`}
                          title={`Edit ${label}`}
                          submitLabel="Save Shift"
                          action={(formData) => updateShiftAction(locationId, shift.id, shift.updatedAt, formData)}
                          onSaved={saved}
                          onCancel={() => show(null)}
                        >
                          {(field) => (
                            <div className="grid gap-3 sm:grid-cols-3">
                              <Select
                                {...field}
                                name="dayOfWeek"
                                label="Day"
                                required
                                options={Object.fromEntries(DAYS.map((name, index) => [String(index), name]))}
                                defaultValue={String(shift.dayOfWeek)}
                              />
                              <Input {...field} name="start" label="Start time" required type="time" defaultValue={shift.start} />
                              <Input {...field} name="end" label="End time" required type="time" defaultValue={shift.end} />
                            </div>
                          )}
                        </InlineForm>
                      </li>
                    );
                  }
                  return (
                    <li key={shift.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2 text-sm">
                      <span className="w-24 text-slate-900">{day}</span>
                      <span className="text-slate-700 tabular-nums">{formatRange(shift.start, shift.end)}</span>
                      <span className="ml-auto flex items-center gap-2">
                        {open?.kind === "remove" && open.id === shift.id ? (
                          <>
                            <span className="text-xs text-slate-700">Remove this shift?</span>
                            <SmallButton
                              tone="danger"
                              disabled={pending}
                              onClick={() => run(() => removeShiftAction(locationId, shift.id, shift.updatedAt))}
                            >
                              {pending ? "Removing…" : "Yes, remove"}
                            </SmallButton>
                            <SmallButton disabled={pending} onClick={() => show(null)}>
                              Keep
                            </SmallButton>
                          </>
                        ) : (
                          <>
                            <SmallButton onClick={() => show({ kind: "edit", id: shift.id })}>
                              Edit<span className="sr-only"> {label}</span>
                            </SmallButton>
                            <SmallButton tone="danger" onClick={() => show({ kind: "remove", id: shift.id })}>
                              Remove<span className="sr-only"> {label}</span>
                            </SmallButton>
                          </>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
      <p className="mt-4 text-xs text-slate-500">
        Changing a shift doesn&apos;t move booked visits. Visits left outside a provider&apos;s hours are flagged on the{" "}
        <Link href="/schedule" prefetch={false} className="font-medium text-teal-700 hover:underline">
          Schedule
        </Link>
        .
      </p>
    </ClinicalCard>
  );
}
