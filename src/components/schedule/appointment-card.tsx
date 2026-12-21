"use client";

import Link from "next/link";
import {
  type AppointmentItem,
  canStartNote,
  editMode,
  formatTime,
  type ScheduleAccess,
  type StatusChange,
} from "@/src/lib/appointment-format";
import { VISIT_TYPE_LABELS } from "@/src/lib/encounter-format";
import { Badge, Notice } from "../clinical/ui";
import { StatusActions } from "./status-actions";
import { StatusPill } from "./status-pill";

const NOTE_BUTTON =
  "rounded border border-teal-700 px-3 py-1 text-xs font-semibold text-teal-800 hover:bg-teal-50 disabled:cursor-not-allowed disabled:border-slate-300 disabled:text-slate-400 disabled:hover:bg-transparent";

export function AppointmentCard({
  appointment,
  access,
  busy,
  error,
  onChange,
  onEdit,
  onCancel,
  onStartNote,
}: {
  appointment: AppointmentItem;
  access: ScheduleAccess;
  busy: boolean;
  error: string | null;
  onChange: (change: StatusChange) => void;
  onEdit: () => void;
  onCancel: () => void;
  onStartNote: () => void;
}) {
  const { patient, status, timeZone, roomNumber } = appointment;
  const closed = status === "CANCELLED" || status === "NO_SHOW";
  const time = formatTime(appointment.startTime, timeZone);

  return (
    <li
      aria-label={`${time}, ${patient.name}`}
      className={`flex flex-col gap-3 px-4 py-4 sm:flex-row sm:gap-5 ${closed ? "bg-slate-50" : ""}`}
    >
      <div className="shrink-0 sm:w-24">
        <p className="font-semibold text-slate-900 tabular-nums">{time}</p>
        <p className="text-xs text-slate-500">{appointment.durationMinutes} min</p>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {access.canOpenChart ? (
            // No prefetch: opening a chart is an audited VIEW.
            <Link
              href={`/patients/${patient.id}`}
              prefetch={false}
              className="font-semibold text-teal-800 hover:underline"
            >
              {patient.name}
            </Link>
          ) : (
            <span className="font-semibold text-slate-900">{patient.name}</span>
          )}
          <span className="text-xs text-slate-500">
            <span className="font-mono">{patient.mrn}</span> · {patient.age}
          </span>
          <span className="ml-auto flex flex-wrap items-center gap-1.5">
            {appointment.outsideHours && <Badge className="bg-orange-100 text-orange-900">⚠ Outside Clinic Hours</Badge>}
            <StatusPill status={status} />
          </span>
        </div>
        <p className="mt-1 text-sm text-slate-800">{appointment.reasonForVisit}</p>
        <p className="mt-1 flex flex-wrap gap-x-2 text-xs text-slate-600">
          <span>{VISIT_TYPE_LABELS[appointment.visitType]}</span>
          <span aria-hidden>·</span>
          <span>{appointment.provider.name}</span>
          <span aria-hidden>·</span>
          <span>{appointment.location.name}</span>
          <span aria-hidden>·</span>
          {access.canManage && editMode(status) ? (
            <button type="button" disabled={busy} onClick={onEdit} className="font-medium text-teal-700 hover:underline">
              {roomNumber ? `Room: ${roomNumber}` : "Assign room"}
            </button>
          ) : (
            <span>{roomNumber ? `Room: ${roomNumber}` : "No room"}</span>
          )}
          {appointment.checkedInAt && (
            <>
              <span aria-hidden>·</span>
              <span>Checked in {formatTime(appointment.checkedInAt, timeZone)}</span>
            </>
          )}
        </p>
        {appointment.cancellationReason && (
          <p className="mt-1 text-xs text-slate-600">Cancelled: {appointment.cancellationReason}</p>
        )}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          {access.canManage ? (
            <StatusActions
              appointment={appointment}
              disabled={busy}
              onChange={onChange}
              onEdit={onEdit}
              onCancel={onCancel}
            />
          ) : (
            <span />
          )}
          <NoteButton appointment={appointment} access={access} busy={busy} onStart={onStartNote} />
        </div>
        {error && (
          <div className="mt-3 -mb-3">
            <Notice tone="error">{error}</Notice>
          </div>
        )}
      </div>
    </li>
  );
}

function NoteButton({
  appointment: { patient, noteId, hasNote, status },
  access,
  busy,
  onStart,
}: {
  appointment: AppointmentItem;
  access: ScheduleAccess;
  busy: boolean;
  onStart: () => void;
}) {
  if (noteId) {
    return (
      <Link href={`/patients/${patient.id}/encounters/${noteId}`} prefetch={false} className={NOTE_BUTTON}>
        Open SOAP Note
      </Link>
    );
  }
  if (!access.canEditNotes || hasNote || status === "CANCELLED" || status === "NO_SHOW") return null;
  const ready = canStartNote(status);
  return (
    <span className="flex items-center gap-2">
      {!ready && <span className="text-xs text-slate-500">Check in first</span>}
      <button type="button" disabled={busy || !ready} onClick={onStart} className={NOTE_BUTTON}>
        Start SOAP Note
      </button>
    </span>
  );
}
