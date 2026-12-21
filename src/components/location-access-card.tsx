"use client";

import { useState, useTransition } from "react";
import { saveLocationAccess } from "@/app/(app)/admin/staff/actions";
import type { StaffLocations } from "@/src/lib/location-access";
import { Badge, ClinicalCard, Notice } from "./clinical/ui";
import { SaveButton } from "./locations/save-button";

/** Which locations a staff member can use, and which one opens first. */
export function LocationAccessCard({ userId, initial }: { userId: string; initial: StaffLocations }) {
  const { locations } = initial;
  const [all, setAll] = useState(initial.all);
  const [assigned, setAssigned] = useState(() => locations.filter((item) => item.assigned).map(({ id }) => id));
  const [defaultId, setDefaultId] = useState(() => locations.find((item) => item.isDefault)?.id ?? null);
  const [message, setMessage] = useState<{ tone: "error" | "info"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const group = `location-access-${userId}`;

  function toggle(id: string, checked: boolean) {
    const next = checked ? [...assigned, id] : assigned.filter((item) => item !== id);
    setAssigned(next);
    // Keeps one default whenever there is a location that can be it.
    if (!defaultId || !next.includes(defaultId)) {
      setDefaultId(locations.find((item) => item.isActive && next.includes(item.id))?.id ?? null);
    }
  }

  function save() {
    startTransition(async () => {
      try {
        const result = await saveLocationAccess({ userId, all, locationIds: assigned, defaultId });
        setMessage(result.ok ? { tone: "info", text: "Location access saved." } : { tone: "error", text: result.error });
      } catch {
        setMessage({ tone: "error", text: "Couldn't save this change. Please try again." });
      }
    });
  }

  const choice = (value: boolean, label: string, hint: string) => (
    <label className="flex cursor-pointer items-start gap-3">
      <input
        type="radio"
        name={`${group}-scope`}
        checked={all === value}
        onChange={() => setAll(value)}
        className="mt-0.5 size-4 accent-teal-700"
      />
      <span>
        <span className="block text-sm text-slate-900">{label}</span>
        <span className="block text-xs text-slate-500">{hint}</span>
      </span>
    </label>
  );

  return (
    <ClinicalCard title="Location Access" subtitle="Limits which locations this person sees and books on the Schedule.">
      <form
        aria-label="Location access"
        onSubmit={(event) => {
          event.preventDefault();
          if (!pending) save();
        }}
      >
        {message && <Notice tone={message.tone}>{message.text}</Notice>}
        <div role="radiogroup" aria-label="Access" className="space-y-2.5">
          {choice(true, "All Locations in Organization", "Includes locations added later.")}
          {choice(false, "Specific Assigned Locations", "Only the locations checked below.")}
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
                  <label className={`flex items-center gap-2 text-xs ${checked && isActive ? "cursor-pointer text-slate-700" : "text-slate-400"}`}>
                    <input
                      type="radio"
                      name={`${group}-default`}
                      aria-label={`${name} is the default`}
                      checked={defaultId === id}
                      disabled={!checked || !isActive}
                      onChange={() => setDefaultId(id)}
                      className="size-4 accent-teal-700"
                    />
                    {defaultId === id ? <Badge className="bg-teal-100 text-teal-900">Default</Badge> : "Default"}
                  </label>
                </li>
              );
            })}
          </ul>
        )}
        <div className="mt-4 flex justify-end">
          <SaveButton pending={pending}>Save Location Access</SaveButton>
        </div>
      </form>
    </ClinicalCard>
  );
}
