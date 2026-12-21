"use client";

import { useLayoutEffect, useState } from "react";
import { addRoomAction, setRoomActiveAction } from "@/app/(app)/admin/locations/actions";
import { ROOM_TYPE_LABELS, type RoomItem } from "@/src/lib/location-format";
import {
  AddButton,
  Badge,
  ClinicalCard,
  EmptyState,
  InlineForm,
  Input,
  Notice,
  Select,
  SmallButton,
  useClinicalChange,
} from "../clinical/ui";

/** A physical location's rooms, with add, activate and deactivate. */
export function RoomsCard({ locationId, isOpen, rooms }: { locationId: string; isOpen: boolean; rooms: RoomItem[] }) {
  const [adding, setAdding] = useState(false);
  const { pending, message, setMessage, run } = useClinicalChange<null>(() => setAdding(false));
  // Next.js keeps hidden pages alive; don't come back to a half-open form.
  useLayoutEffect(() => () => setAdding(false), []);

  return (
    <ClinicalCard
      title="Rooms"
      subtitle="In-clinic visits need an active room before the patient can be moved out of the waiting area."
      action={
        isOpen && !adding ? (
          <AddButton
            onClick={() => {
              setAdding(true);
              setMessage(null);
            }}
          >
            Add Room
          </AddButton>
        ) : undefined
      }
    >
      {message && <Notice tone={message.tone}>{message.text}</Notice>}
      {adding && (
        <InlineForm
          id={`room-new-${locationId}`}
          title="Add Room"
          submitLabel="Add Room"
          action={(formData) => addRoomAction(locationId, formData)}
          onSaved={(_, text) => {
            setAdding(false);
            setMessage(text ? { tone: "info", text } : null);
          }}
          onCancel={() => setAdding(false)}
        >
          {(field) => (
            <div className="grid gap-3 sm:grid-cols-[1fr_12rem]">
              <Input {...field} name="name" label="Room name" required maxLength={50} placeholder="e.g. Exam 3" />
              <Select {...field} name="roomType" label="Room type" required options={ROOM_TYPE_LABELS} defaultValue="EXAM" />
            </div>
          )}
        </InlineForm>
      )}
      {rooms.length === 0 ? (
        <EmptyState>No rooms yet. In-clinic visits here can&apos;t go past check-in until one is added.</EmptyState>
      ) : (
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 text-xs text-slate-500">
            <tr>
              <th className="py-2 pr-3 font-medium">Name</th>
              <th className="px-3 py-2 font-medium">Type</th>
              <th className="px-3 py-2 font-medium">Status</th>
              <th className="py-2 pl-3">
                <span className="sr-only">Change status</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rooms.map(({ id, name, roomType, isActive, updatedAt }) => (
              <tr key={id}>
                <td className={`py-2.5 pr-3 font-medium ${isActive ? "text-slate-900" : "text-slate-500"}`}>{name}</td>
                <td className="px-3 py-2.5 text-slate-700">{ROOM_TYPE_LABELS[roomType]}</td>
                <td className="px-3 py-2.5">
                  <Badge className={isActive ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-700"}>
                    {isActive ? "Active" : "Inactive"}
                  </Badge>
                </td>
                <td className="py-2.5 pl-3 text-right">
                  <SmallButton
                    tone={isActive ? "danger" : "default"}
                    disabled={pending}
                    onClick={() => run(() => setRoomActiveAction(locationId, id, updatedAt, !isActive))}
                  >
                    {isActive ? "Deactivate" : "Activate"}
                    <span className="sr-only"> {name}</span>
                  </SmallButton>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </ClinicalCard>
  );
}
