"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLayoutEffect, useRef, useState, useTransition } from "react";
import {
  changeRoomAction,
  changeStatusAction,
  openOrStartNoteAction,
  refreshScheduleAction,
  simulatePaymentAction,
  withdrawLinkAction,
} from "@/app/(app)/schedule/actions";
import {
  type AppointmentItem,
  canCheckIn,
  formatLocalTime,
  formatLongDate,
  formatTime,
  type LocationOption,
  type SavedDay,
  type ScheduleAccess,
  type ScheduleDay,
  scheduleHref,
  type ScheduleQuery,
  type StatusChange,
} from "@/src/lib/appointment-format";
import { type ActionResult, formatIsoDate } from "@/src/lib/clinical-format";
import type { Option } from "@/src/lib/encounter-format";
import { useAutoRefresh } from "../use-auto-refresh";
import { AppointmentCard } from "./appointment-card";
import { AppointmentDrawer, type DrawerValues } from "./appointment-drawer";
import { CancelDialog } from "./cancel-dialog";
import { CheckInDialog } from "./check-in-dialog";
import { EligibilityDrawer } from "./eligibility-drawer";
import { PaymentDrawer } from "./payment-drawer";
import { RoomBoard } from "./room-board";
import { ScheduleControls } from "./schedule-controls";

type Open =
  | { kind: "book" }
  | { kind: "edit" | "cancel" | "collect" | "check-in" | "eligibility" | "follow-up"; appointment: AppointmentItem }
  | null;

/** Today's list by what happens next. Empty groups are left out. */
function groupToday(appointments: AppointmentItem[]) {
  const group = ({ status, isTelehealth }: AppointmentItem) => {
    if (status === "COMPLETED") return "Ready for Checkout";
    if (status === "CANCELLED" || status === "NO_SHOW") return "Cancelled & No Show";
    if (isTelehealth) return "Telehealth";
    return canCheckIn(status, isTelehealth) ? "Standby" : "In Clinic";
  };
  return ["Standby", "Telehealth", "In Clinic", "Ready for Checkout", "Cancelled & No Show"]
    .map((title) => ({ title, items: appointments.filter((item) => group(item) === title) }))
    .filter(({ items }) => items.length > 0);
}

/** The day's list. Saves update it in place, so they never record another VIEW. */
export function ScheduleWorkspace({
  initial,
  query,
  today,
  timeZone,
  access,
  currentUserId,
  providers,
  locations,
  limitedTo,
}: {
  initial: ScheduleDay;
  query: ScheduleQuery;
  today: string;
  /** The clinic's, for the time of the last update. */
  timeZone: string;
  access: ScheduleAccess;
  currentUserId: string;
  providers: Option[];
  locations: LocationOption[];
  /** Set for staff limited to certain locations; `locations` then holds only theirs. */
  limitedTo: { defaultLocationId: string } | null;
}) {
  const router = useRouter();
  const [day, setDay] = useState(initial);
  const [open, setOpen] = useState<Open>(null);
  const [notice, setNotice] = useState<{ text: string; otherDay: string | null } | null>(null);
  const [error, setError] = useState<{ id: string; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const [refreshing, startRefreshing] = useTransition();
  const [offline, setOffline] = useState(false);
  // Counts saves, so an update that was asked for before a save can't undo it on screen.
  const saves = useRef(0);
  // Today only, and never under an open form.
  useAutoRefresh(() => {
    if (open || pending || refreshing) return;
    const asked = saves.current;
    startRefreshing(async () => {
      const result = await refreshScheduleAction(query).catch(() => null);
      setOffline(!result?.ok);
      if (result?.ok && saves.current === asked) setDay(result.data);
    });
  }, day.date === today);
  // Next.js keeps hidden pages alive; close the drawer so it doesn't reappear.
  useLayoutEffect(() => () => setOpen(null), []);

  function show(fresh: ScheduleDay) {
    saves.current += 1;
    setDay(fresh);
    setOffline(false);
  }

  function saved({ day: fresh, savedDate }: SavedDay, text?: string) {
    show(fresh);
    setOpen(null);
    setError(null);
    setNotice(text ? { text, otherDay: savedDate === fresh.date ? null : savedDate } : null);
  }

  /** Runs a one-click change and shows its error on the appointment's card. */
  function save(id: string, action: () => Promise<ActionResult<SavedDay>>) {
    setOpen(null);
    startTransition(async () => {
      try {
        const result = await action();
        if (result.ok) saved(result.data, result.notice);
        else setError({ id, text: result.errors.form });
      } catch {
        setError({ id, text: "Couldn't reach the server. Check your connection and try again." });
      }
    });
  }

  const changeStatus = ({ id, updatedAt }: AppointmentItem, change: StatusChange, reason?: string, roomId?: string) =>
    save(id, () => changeStatusAction(query, id, updatedAt, change, reason, roomId));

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

  /** Saved inside the check-in popup: it carries on with the fresh visit. */
  function verified({ day: fresh }: SavedDay) {
    show(fresh);
    setOpen((current) => {
      if (current?.kind !== "check-in") return current;
      const appointment = fresh.appointments.find(({ id }) => id === current.appointment.id);
      return appointment ? { kind: "check-in", appointment } : null;
    });
  }

  const count = day.appointments.length;
  const openLocations = locations.map(({ id, name, isTelehealth }) => ({ id, name, isTelehealth }));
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
    roomId: "",
    reasonForVisit: "",
  };

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Schedule</h1>
          {day.date === today && (
            <p className={`text-xs ${offline ? "font-semibold text-red-700" : "text-slate-600"}`}>
              {offline ? "Not updating. Last update " : "Updated "}
              {formatTime(day.loadedAt, timeZone)}
            </p>
          )}
        </div>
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
          {access.canRoom || access.canCollect ? (
            <>
              <span className="font-semibold text-slate-800">Limited access.</span> You can{" "}
              {[access.canRoom && "room patients and check telehealth eligibility", access.canCollect && "take payments"]
                .filter(Boolean)
                .join(", and ")}
              .
            </>
          ) : (
            <span className="font-semibold text-slate-800">View only.</span>
          )}{" "}
          Booking needs the <code className="rounded bg-slate-100 px-1">schedule.manage</code> permission.
        </p>
      )}
      {access.canManage && !access.canCheckIn && (
        <p className="mb-4 rounded-md border border-slate-200 bg-white px-4 py-2 text-xs text-slate-600">
          The front desk checks patients in. It also needs the{" "}
          <code className="rounded bg-slate-100 px-1">payments.collect</code> permission.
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

      {day.board && <RoomBoard rooms={day.board} loadedAt={day.loadedAt} />}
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
          (day.date === today ? groupToday(day.appointments) : [{ title: null, items: day.appointments }]).map(
            ({ title, items }) => (
              <div key={title} className="mt-4">
                {title && (
                  <h3 className="mb-1.5 text-sm font-semibold text-slate-900">
                    {title} <span className="font-normal text-slate-500">({items.length})</span>
                  </h3>
                )}
                <ul className="divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200 bg-white">
                  {items.map((appointment) => (
                    <AppointmentCard
                      key={appointment.id}
                      appointment={appointment}
                      access={access}
                      loadedAt={day.loadedAt}
                      busy={pending}
                      error={error?.id === appointment.id ? error.text : null}
                      onChange={(change, roomId) => changeStatus(appointment, change, undefined, roomId)}
                      onChangeRoom={(roomId) =>
                        save(appointment.id, () => changeRoomAction(query, appointment.id, appointment.updatedAt, roomId))
                      }
                      onCheckIn={() => setOpen({ kind: "check-in", appointment })}
                      onVerify={() => setOpen({ kind: "eligibility", appointment })}
                      onFollowUp={() => setOpen({ kind: "follow-up", appointment })}
                      onCollect={() => setOpen({ kind: "collect", appointment })}
                      onWithdraw={() =>
                        save(appointment.id, () => withdrawLinkAction(query, appointment.id, appointment.updatedAt))
                      }
                      onSimulate={() => save(appointment.id, () => simulatePaymentAction(query, appointment.id))}
                      onEdit={() => setOpen({ kind: "edit", appointment })}
                      onCancel={() => setOpen({ kind: "cancel", appointment })}
                      onStartNote={() => startNote(appointment)}
                    />
                  ))}
                </ul>
              </div>
            ),
          )
        )}
      </section>

      {open?.kind === "cancel" && (
        <CancelDialog
          appointment={open.appointment}
          onConfirm={(reason) => changeStatus(open.appointment, "cancel", reason)}
          onClose={() => setOpen(null)}
        />
      )}
      {open?.kind === "check-in" && (
        <CheckInDialog
          appointment={open.appointment}
          query={query}
          onSaved={saved}
          onVerified={verified}
          onClose={() => setOpen(null)}
        />
      )}
      {open?.kind === "eligibility" && (
        <EligibilityDrawer
          appointment={open.appointment}
          query={query}
          onSaved={saved}
          onClose={() => setOpen(null)}
        />
      )}
      {open?.kind === "collect" && (
        <PaymentDrawer
          appointment={open.appointment}
          query={query}
          onSaved={saved}
          onClose={() => setOpen(null)}
        />
      )}
      {(open?.kind === "book" || open?.kind === "edit" || open?.kind === "follow-up") && (
        <AppointmentDrawer
          appointment={open.kind === "edit" ? open.appointment : null}
          followUpFor={open.kind === "follow-up" ? open.appointment.patient : null}
          defaults={
            open.kind === "edit"
              ? editValues(open.appointment)
              : open.kind === "follow-up"
                ? followUpValues(open.appointment)
                : newValues
          }
          query={query}
          providers={providers}
          locations={openLocations}
          shifts={day.shifts}
          rooms={day.rooms}
          onSaved={saved}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}

/** The same provider and place. Staff choose the day and time. */
const followUpValues = (appointment: AppointmentItem): DrawerValues => ({
  ...editValues(appointment),
  date: "",
  time: "",
  durationMinutes: "20",
  visitType: "FOLLOW_UP",
  roomId: "",
  reasonForVisit: "",
});

const editValues = (appointment: AppointmentItem): DrawerValues => ({
  providerId: appointment.provider.id,
  locationId: appointment.location.id,
  date: appointment.date,
  time: appointment.time,
  durationMinutes: String(appointment.durationMinutes),
  visitType: appointment.visitType,
  roomId: appointment.roomId ?? "",
  reasonForVisit: appointment.reasonForVisit,
});
