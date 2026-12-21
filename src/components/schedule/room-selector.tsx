"use client";

import { useEffect, useState } from "react";
import { loadRoomChoicesAction } from "@/app/(app)/schedule/actions";
import type { AppointmentItem, RoomChoice } from "@/src/lib/appointment-format";
import { ROOM_TYPE_LABELS } from "@/src/lib/location-format";
import { Badge, Notice, SmallButton } from "../clinical/ui";

/** Picks a room inside the appointment card. Occupied rooms warn but can still be used. */
export function RoomSelector({
  appointment,
  submitLabel,
  busy,
  onChoose,
  onClose,
}: {
  appointment: Pick<AppointmentItem, "id" | "roomId" | "location">;
  submitLabel: string;
  busy: boolean;
  onChoose: (roomId: string) => void;
  onClose: () => void;
}) {
  const { id, roomId: planned, location } = appointment;
  const [rooms, setRooms] = useState<RoomChoice[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [roomId, setRoomId] = useState(planned ?? "");

  // Read when it opens, so "occupied" is current and not from the page load.
  useEffect(() => {
    let current = true;
    loadRoomChoicesAction(id).then(
      (result) => {
        if (!current) return;
        if (result.ok) setRooms(result.data);
        else setError(result.errors.form);
      },
      () => current && setError("Couldn't load the rooms. Check your connection and try again."),
    );
    return () => {
      current = false;
    };
  }, [id]);

  const chosen = rooms?.find((room) => room.id === roomId);

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (chosen && !busy) onChoose(chosen.id);
      }}
      className="mt-3 rounded-md border border-teal-200 bg-teal-50/40 p-3"
    >
      <fieldset disabled={busy}>
        <legend className="float-left mb-2 w-full text-sm font-semibold text-slate-900">Choose a room</legend>
        <div className="clear-both">
          {error && <Notice tone="error">{error}</Notice>}
          {!rooms && !error && <p className="text-xs text-slate-600">Loading rooms…</p>}
          {rooms?.length === 0 && (
            <p className="text-xs text-slate-700">
              {location.name} has no active rooms. A clinic admin can add one under Locations.
            </p>
          )}
          <div className="grid gap-1.5">
            {rooms?.map(({ id: value, name, roomType, occupiedBy }) => (
              <label
                key={value}
                className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 rounded border border-slate-200 bg-white px-3 py-1.5 text-sm has-checked:border-teal-700 has-checked:bg-teal-50"
              >
                <input
                  type="radio"
                  name={`room-${id}`}
                  value={value}
                  checked={roomId === value}
                  onChange={() => setRoomId(value)}
                  className="size-4 accent-teal-700"
                />
                <span className="font-medium text-slate-900">{name}</span>
                <span className="text-xs text-slate-500">{ROOM_TYPE_LABELS[roomType]}</span>
                <span className="ml-auto">
                  {occupiedBy.length > 0 ? (
                    <Badge className="bg-amber-100 text-amber-900">Occupied · {occupiedBy.join(", ")}</Badge>
                  ) : (
                    <Badge className="bg-emerald-100 text-emerald-800">Available</Badge>
                  )}
                </span>
              </label>
            ))}
          </div>
          {chosen && chosen.occupiedBy.length > 0 && (
            <p role="status" className="mt-2 text-xs text-amber-900">
              ⚠ {chosen.name} already has a patient in it. You can still use it.
            </p>
          )}
        </div>
      </fieldset>
      <div className="mt-3 flex items-center gap-2">
        <button
          type="submit"
          disabled={busy || !chosen}
          className="rounded bg-teal-700 px-3 py-1 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
        >
          {submitLabel}
        </button>
        <SmallButton disabled={busy} onClick={onClose}>
          Close
        </SmallButton>
      </div>
    </form>
  );
}
