"use client";

import { useState, useTransition } from "react";
import { saveLocationAccess } from "@/app/(app)/admin/staff/actions";
import type { StaffLocations } from "@/src/lib/location-access";
import { ClinicalCard, Notice } from "./clinical/ui";
import { SaveButton } from "./locations/save-button";
import { LocationPicker } from "./staff/location-picker";

/** Which locations a staff member can use, and which one opens first. */
export function LocationAccessCard({ userId, initial }: { userId: string; initial: StaffLocations }) {
  const { locations } = initial;
  const [choice, setChoice] = useState(() => ({
    all: initial.all,
    assigned: locations.filter((item) => item.assigned).map(({ id }) => id),
    defaultId: locations.find((item) => item.isDefault)?.id ?? null,
  }));
  const [message, setMessage] = useState<{ tone: "error" | "info"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function save() {
    const { all, assigned, defaultId } = choice;
    startTransition(async () => {
      try {
        const result = await saveLocationAccess({ userId, all, locationIds: assigned, defaultId });
        setMessage(result.ok ? { tone: "info", text: "Location access saved." } : { tone: "error", text: result.error });
      } catch {
        setMessage({ tone: "error", text: "Couldn't save this change. Please try again." });
      }
    });
  }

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
        <LocationPicker id={userId} locations={locations} value={choice} onChange={setChoice} />
        <div className="mt-4 flex justify-end">
          <SaveButton pending={pending}>Save Location Access</SaveButton>
        </div>
      </form>
    </ClinicalCard>
  );
}
