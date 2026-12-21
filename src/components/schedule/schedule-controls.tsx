"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { addDays, scheduleHref, type ScheduleQuery } from "@/src/lib/appointment-format";
import { isScheduleDate } from "@/src/lib/appointment-input";
import type { Option } from "@/src/lib/encounter-format";
import { INPUT_CLASS } from "../form-fields";

const BUTTON = "rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50";

/** Day buttons, date picker and filters. All of them live in the page address. */
export function ScheduleControls({
  query,
  today,
  providers,
  locations,
  limited,
}: {
  query: ScheduleQuery;
  today: string;
  providers: Option[];
  locations: Option[];
  /** Whether this user may use only some locations. */
  limited: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const show = (change: Partial<ScheduleQuery>) =>
    startTransition(() => router.push(scheduleHref({ ...query, ...change })));
  // No prefetch: loading a day is an audited VIEW.
  const dayLink = (date: string, label: string) => (
    <Link
      href={scheduleHref({ ...query, date })}
      prefetch={false}
      aria-current={date === query.date ? "date" : undefined}
      className={`${BUTTON} aria-[current]:border-teal-700 aria-[current]:text-teal-800`}
    >
      {label}
    </Link>
  );

  return (
    <div className="mb-5 flex flex-wrap items-end gap-3 rounded-lg border border-slate-200 bg-white p-3">
      <div role="group" aria-label="Day" className="flex gap-1.5">
        {dayLink(addDays(query.date, -1), "‹ Prev Day")}
        {dayLink(today, "Today")}
        {dayLink(addDays(query.date, 1), "Next Day ›")}
      </div>
      <label className="text-xs font-medium text-slate-600">
        Date
        <input
          type="date"
          defaultValue={query.date}
          onChange={(event) => {
            const { value } = event.target;
            // Ignores half-typed years.
            if (isScheduleDate(value) && value !== query.date) show({ date: value });
          }}
          className={INPUT_CLASS}
        />
      </label>
      <Filter
        label="Provider"
        all="All providers"
        value={query.providerId}
        options={providers}
        onChange={(providerId) => show({ providerId })}
      />
      <Filter
        label="Location"
        all={!limited ? "All locations" : locations.length > 1 ? "All my locations" : null}
        value={query.locationId}
        options={locations}
        onChange={(locationId) => show({ locationId })}
      />
      <button type="button" onClick={() => startTransition(() => router.refresh())} className={BUTTON}>
        Refresh
      </button>
      {pending && (
        <span role="status" className="py-1.5 text-xs text-slate-500">
          Loading…
        </span>
      )}
    </div>
  );
}

function Filter({
  label,
  all,
  value,
  options,
  onChange,
}: {
  label: string;
  /** Null leaves out the "all" choice. */
  all: string | null;
  value: string;
  options: Option[];
  onChange: (id: string) => void;
}) {
  return (
    <label className="text-xs font-medium text-slate-600">
      {label}
      <select defaultValue={value} onChange={(event) => onChange(event.target.value)} className={INPUT_CLASS}>
        {(all !== null || value === "") && <option value="">{all ?? "All my locations"}</option>}
        {options.map(({ id, name }) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}
