"use client";

import type { StaffLocation } from "@/src/lib/location-access";
import type { LocationChoice } from "@/src/lib/staff-input";
import { Badge } from "../clinical/ui";

type Location = Pick<StaffLocation, "id" | "name" | "isActive">;

/** All locations, or chosen ones with a default. `id` keeps the radio groups of two pickers apart. */
export function LocationPicker({
  id: pickerId,
  locations,
  value,
  onChange,
}: {
  id: string;
  locations: Location[];
  value: LocationChoice;
  onChange: (value: LocationChoice) => void;
}) {
  const { all, assigned, defaultId } = value;
  const group = `location-access-${pickerId}`;

  function toggle(id: string, checked: boolean) {
    const next = checked ? [...assigned, id] : assigned.filter((item) => item !== id);
    // Keeps one default whenever there is a location that can be it.
    const keepsDefault = defaultId !== null && next.includes(defaultId);
    onChange({
      all,
      assigned: next,
      defaultId: keepsDefault
        ? defaultId
        : (locations.find((item) => item.isActive && next.includes(item.id))?.id ?? null),
    });
  }

  const scope = (scopeAll: boolean, label: string, hint: string) => (
    <label className="flex cursor-pointer items-start gap-3">
      <input
        type="radio"
        name={`${group}-scope`}
        checked={all === scopeAll}
        onChange={() => onChange({ ...value, all: scopeAll })}
        className="mt-0.5 size-4 accent-teal-700"
      />
      <span>
        <span className="block text-sm text-slate-900">{label}</span>
        <span className="block text-xs text-slate-500">{hint}</span>
      </span>
    </label>
  );

  return (
    <>
      <div role="radiogroup" aria-label="Access" className="space-y-2.5">
        {scope(true, "All Locations in Organization", "Includes locations added later.")}
        {scope(false, "Specific Assigned Locations", "Only the locations checked below.")}
      </div>
      {!all && (
        <ul className="mt-3 ml-7 divide-y divide-slate-100 rounded-md border border-slate-200">
          {locations.map(({ id, name, isActive }) => {
            const checked = assigned.includes(id);
            return (
              <li key={id} className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5 text-sm">
                <label className="flex cursor-pointer items-center gap-3 text-slate-900">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(event) => toggle(id, event.target.checked)}
                    className="size-4 accent-teal-700"
                  />
                  {name}
                  {!isActive && <Badge className="bg-slate-200 text-slate-700">Inactive</Badge>}
                </label>
                <label
                  className={`flex items-center gap-2 text-xs ${checked && isActive ? "cursor-pointer text-slate-700" : "text-slate-400"}`}
                >
                  <input
                    type="radio"
                    name={`${group}-default`}
                    aria-label={`${name} is the default`}
                    checked={defaultId === id}
                    disabled={!checked || !isActive}
                    onChange={() => onChange({ ...value, defaultId: id })}
                    className="size-4 accent-teal-700"
                  />
                  {defaultId === id ? <Badge className="bg-teal-100 text-teal-900">Default</Badge> : "Default"}
                </label>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
