"use client";

import type { AppointmentStatus } from "@/app/generated/prisma/enums";
import type { RoomCard } from "@/src/lib/appointment-format";
import { ROOM_TYPE_LABELS } from "@/src/lib/location-format";
import { StatusPill } from "./status-pill";
import { RoomTime } from "./wait-timer";

/** The card's edge repeats the color of the patient's status. */
const EDGE: Partial<Record<AppointmentStatus, string>> = {
  IN_ROOM: "border-l-blue-700",
  READY_FOR_PROVIDER: "border-l-emerald-700",
  WITH_PROVIDER: "border-l-teal-700",
  NEEDS_PROCEDURE: "border-l-red-700",
  PROCEDURE_DONE: "border-l-purple-700",
};

/** Every active room: free, or who is in it, for what, and how long. */
export function RoomBoard({ rooms, loadedAt }: { rooms: RoomCard[]; loadedAt: string }) {
  if (rooms.length === 0) return null;
  const locations = [...new Map(rooms.map(({ location }) => [location.id, location])).values()];
  const used = rooms.filter(({ visits }) => visits.length > 0).length;
  return (
    <section aria-labelledby="room-board-title" className="mb-4 rounded-lg border border-slate-200 bg-white px-5 py-3.5">
      <h2 id="room-board-title" className="font-semibold text-slate-900">
        Exam Rooms{" "}
        <span className="text-sm font-normal text-slate-600">
          {used} of {rooms.length} in use
        </span>
      </h2>
      {locations.map((location) => (
        <div key={location.id} className="mt-2">
          <h3 className="text-xs font-medium text-slate-600">{location.name}</h3>
          <ul className="mt-1.5 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {rooms
              .filter((room) => room.location.id === location.id)
              .map((room) => (
                <Room key={room.id} room={room} loadedAt={loadedAt} />
              ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

function Room({ room: { name, roomType, visits }, loadedAt }: { room: RoomCard; loadedAt: string }) {
  const free = visits.length === 0;
  return (
    <li
      className={`rounded-md border px-3 py-2 text-sm ${
        free ? "border-dashed border-slate-300" : `border-l-4 border-slate-200 bg-slate-50 ${EDGE[visits[0].status] ?? ""}`
      }`}
    >
      <p className="flex items-center justify-between gap-2">
        <span className="font-semibold text-slate-900">{name}</span>
        {free ? (
          <span className="flex items-center gap-1.5 text-xs font-medium text-green-800">
            <span aria-hidden className="size-2.5 rounded-full border-2 border-green-600" />
            Available
          </span>
        ) : (
          <span className="text-xs text-slate-600">{ROOM_TYPE_LABELS[roomType]}</span>
        )}
      </p>
      {visits.map(({ id, patient, provider, status, since }) => (
        <div key={id} className="mt-1.5">
          <p className="truncate font-medium text-slate-900">{patient}</p>
          <p className="truncate text-xs text-slate-600">{provider}</p>
          <p className="mt-1 flex items-center justify-between gap-2 text-xs text-slate-900">
            <StatusPill status={status} />
            {since && <RoomTime since={since} loadedAt={loadedAt} />}
          </p>
        </div>
      ))}
    </li>
  );
}
