"use client";

import { useState } from "react";
import { saveHoursAction } from "@/app/(app)/admin/locations/actions";
import type { ClinicalErrors } from "@/src/lib/clinical-format";
import { DAYS, type HoursDay, type LocationDetail, timeZoneLabel } from "@/src/lib/location-format";
import { ClinicalCard, Notice } from "../clinical/ui";
import { SaveButton } from "./save-button";
import { useFormSave } from "./use-form-save";

const TIME_CLASS =
  "rounded-md border border-slate-300 bg-white px-2 py-1 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-teal-700 disabled:bg-slate-100 disabled:text-slate-400";

/** The Sunday to Saturday grid. Its fields are read by parseHours. */
export function HoursGrid({ initial, errors, form }: { initial: HoursDay[]; errors: ClinicalErrors; form: string }) {
  const [days, setDays] = useState(initial);
  const change = (dayOfWeek: number, value: Partial<HoursDay>) =>
    setDays((old) => old.map((day) => (day.dayOfWeek === dayOfWeek ? { ...day, ...value } : day)));

  return (
    <ul className="divide-y divide-slate-100">
      {days.map(({ dayOfWeek, isClosed, open, close }) => {
        const name = DAYS[dayOfWeek];
        const error = errors[`day-${dayOfWeek}`];
        const errorId = `${form}-day-${dayOfWeek}-error`;
        const time = (field: "open" | "close", value: string) => (
          <input
            type="time"
            name={`${field}-${dayOfWeek}`}
            aria-label={`${name} ${field} time`}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            value={isClosed ? "" : value}
            disabled={isClosed}
            onChange={(event) => change(dayOfWeek, { [field]: event.target.value })}
            className={TIME_CLASS}
          />
        );
        return (
          <li key={dayOfWeek} className="py-2.5">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
              <span className="w-24 font-medium text-slate-900">{name}</span>
              <label className="flex w-20 items-center gap-2 text-slate-700">
                <input
                  type="checkbox"
                  name={`closed-${dayOfWeek}`}
                  aria-label={`${name} closed`}
                  checked={isClosed}
                  onChange={(event) => change(dayOfWeek, { isClosed: event.target.checked })}
                  className="size-4 accent-teal-700"
                />
                Closed
              </label>
              <span className="flex items-center gap-2 text-slate-600">
                {time("open", open)} to {time("close", close)}
              </span>
            </div>
            {error && (
              <p id={errorId} className="mt-1.5 text-xs text-red-700">
                {error}
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function HoursEditor({ location }: { location: LocationDetail }) {
  const { id, hours, hoursVersion } = location;
  const { errors, notice, pending, onSubmit } = useFormSave((formData) => saveHoursAction(id, hoursVersion, formData));
  return (
    <ClinicalCard
      title="Weekly Operating Hours"
      subtitle={`${timeZoneLabel(location.timeZone)} time. The whole week saves together.`}
    >
      <form noValidate onSubmit={onSubmit} aria-label="Weekly operating hours">
        {errors.form && <Notice tone="error">{errors.form}</Notice>}
        {notice && <Notice tone="info">{notice}</Notice>}
        {/* Starts over from the saved hours after each save. */}
        <HoursGrid key={hoursVersion} initial={hours} errors={errors} form={`hours-${id}`} />
        <div className="mt-3 flex justify-end">
          <SaveButton pending={pending}>Save Hours</SaveButton>
        </div>
      </form>
    </ClinicalCard>
  );
}
