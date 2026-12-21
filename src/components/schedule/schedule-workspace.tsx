"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLayoutEffect, useState, useTransition } from "react";
import { changeStatusAction, openOrStartNoteAction } from "@/app/(app)/schedule/actions";
import {
  type AppointmentItem,
  formatLocalTime,
  formatLongDate,
  type SavedDay,
  type ScheduleAccess,
  type ScheduleDay,
  scheduleHref,
  type ScheduleQuery,
  type StatusChange,
} from "@/src/lib/appointment-format";
import { formatIsoDate } from "@/src/lib/clinical-format";
import type { Option } from "@/src/lib/encounter-format";
import { AppointmentCard } from "./appointment-card";
import { AppointmentDrawer, type DrawerValues } from "./appointment-drawer";
import { CancelDialog } from "./cancel-dialog";
import { ScheduleControls } from "./schedule-controls";

type Open = { kind: "book" } | { kind: "edit" | "cancel"; appointment: AppointmentItem } | null;

/** The day's list. Saves update it in place, so they never record another VIEW. */
export function ScheduleWorkspace({
  initial,
  query,
  today,
  access,
  currentUserId,
  providers,
  locations,
  limitedTo,
}: {
  initial: ScheduleDay;
  query: ScheduleQuery;
  today: string;
  access: ScheduleAccess;
  currentUserId: string;
  providers: Option[];
  locations: Option[];
  /** Set for staff limited to certain locations; `locations` then holds only theirs. */
  limitedTo: { defaultLocationId: string } | null;
}) {
  const router = useRouter();
  const [day, setDay] = useState(initial);
  const [open, setOpen] = useState<Open>(null);
  const [notice, setNotice] = useState<{ text: string; otherDay: string | null } | null>(null);
  const [error, setError] = useState<{ id: string; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  // Next.js keeps hidden pages alive; close the drawer so it doesn't reappear.
  useLayoutEffect(() => () => setOpen(null), []);

  function saved({ day: fresh, savedDate }: SavedDay, text?: string) {
    setDay(fresh);
    setOpen(null);
    setError(null);
    setNotice(text ? { text, otherDay: savedDate === fresh.date ? null : savedDate } : null);
  }

  function changeStatus({ id, updatedAt }: AppointmentItem, change: StatusChange, reason?: string) {
    setOpen(null);
    startTransition(async () => {
      try {
        const result = await changeStatusAction(query, id, updatedAt, change, reason);
        if (result.ok) saved(result.data);
        else setError({ id, text: result.errors.form });
      } catch {
        setError({ id, text: "Couldn't reach the server. Check your connection and try again." });
      }
    });
  }

  function startNote({ id }: AppointmentItem) {
    startTransition(async () => {
      try {
        const result = await openOrStartNoteAction(query, id);
        if (result.ok) {
          saved(result.data.saved);
          router.push(result.data.href);
        } else setError({ id, text: result.errors.form });
      } catch {
        setError({ id, text: "Couldn't reach the server. Check your connection and try again." });
      }
    });
  }

  const count = day.appointments.length;
  const openLocations = locations.map(({ id, name }) => ({ id, name }));
  const pick = (options: Option[], ids: string[]) =>
    ids.find((id) => options.some((option) => option.id === id)) ?? (options.length === 1 ? options[0].id : "");
  // Suggests the filtered provider, or whoever has hours that day (the user first).
  const working = [...new Set(day.hours.map(({ providerId }) => providerId))];
  const suggested = working.includes(currentUserId) ? [currentUserId] : working.length === 1 ? working : [];
  const newValues: DrawerValues = {
    providerId: pick(providers, [query.providerId, ...suggested]),
    locationId: pick(openLocations, [query.locationId, limitedTo?.defaultLocationId ?? ""]),
    date: query.date,
    time: "",
    durationMinutes: "20",
    visitType: "",
    roomNumber: "",
    reasonForVisit: "",
  };

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">Schedule</h1>
        {access.canManage && (
          <button
            type="button"
            onClick={() => setOpen({ kind: "book" })}
            className="rounded-md bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800"
          >
            + Book Appointment
          </button>
        )}
      </div>
      <ScheduleControls query={query} today={today} providers={providers} locations={openLocations} limited={limitedTo !== null} />

      {!access.canManage && (
        <p className="mb-4 rounded-md border border-slate-200 bg-white px-4 py-2 text-xs text-slate-600">
          <span className="font-semibold text-slate-800">View only.</span> Booking and check-in need the{" "}
          <code className="rounded bg-slate-100 px-1">schedule.manage</code> permission.
        </p>
      )}
      <div role="status">
        {notice && (
          <p className="mb-4 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-900">
            {notice.text}{" "}
            {notice.otherDay && (
              <Link
                href={scheduleHref({ ...query, date: notice.otherDay })}
                prefetch={false}
                className="font-medium underline"
              >
                View {formatIsoDate(notice.otherDay)}
              </Link>
            )}
          </p>
        )}
      </div>

      <section aria-label="Appointments">
        <h2 className="font-semibold text-slate-900">
          {formatLongDate(day.date)}{" "}
          <span className="font-normal text-slate-500">
            · {count} {count === 1 ? "appointment" : "appointments"}
          </span>
        </h2>
        {day.hours.length === 0 ? (
          <p className="mt-0.5 text-sm text-slate-600">No clinic hours set for this day.</p>
        ) : (
          <ul className="mt-0.5 text-sm text-slate-600">
            {day.hours.map((hours) => (
              <li key={hours.id}>
                <span className="font-medium text-slate-800">{hours.provider}</span> · Clinic hours{" "}
                {formatLocalTime(hours.start)} – {formatLocalTime(hours.end)} · {hours.location}
              </li>
            ))}
          </ul>
        )}
        {count === 0 ? (
          <p className="mt-4 rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-600">
            No appointments on this day{(query.providerId || query.locationId) && " for these filters"}.
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200 bg-white">
            {day.appointments.map((appointment) => (
              <AppointmentCard
                key={appointment.id}
                appointment={appointment}
                access={access}
                busy={pending}
                error={error?.id === appointment.id ? error.text : null}
                onChange={(change) => changeStatus(appointment, change)}
                onEdit={() => setOpen({ kind: "edit", appointment })}
                onCancel={() => setOpen({ kind: "cancel", appointment })}
                onStartNote={() => startNote(appointment)}
              />
            ))}
          </ul>
        )}
      </section>

      {open?.kind === "cancel" && (
        <CancelDialog
          appointment={open.appointment}
          onConfirm={(reason) => changeStatus(open.appointment, "cancel", reason)}
          onClose={() => setOpen(null)}
        />
      )}
      {(open?.kind === "book" || open?.kind === "edit") && (
        <AppointmentDrawer
          appointment={open.kind === "edit" ? open.appointment : null}
          defaults={open.kind === "edit" ? editValues(open.appointment) : newValues}
          query={query}
          providers={providers}
          locations={openLocations}
          shifts={day.shifts}
          onSaved={saved}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}

const editValues = (appointment: AppointmentItem): DrawerValues => ({
  providerId: appointment.provider.id,
  locationId: appointment.location.id,
  date: appointment.date,
  time: appointment.time,
  durationMinutes: String(appointment.durationMinutes),
  visitType: appointment.visitType,
  roomNumber: appointment.roomNumber ?? "",
  reasonForVisit: appointment.reasonForVisit,
});
