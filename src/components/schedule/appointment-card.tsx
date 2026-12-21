"use client";

import Link from "next/link";
import { useState } from "react";
import {
  type AppointmentItem,
  canStartNote,
  canStartTelehealth,
  editMode,
  formatTime,
  needsRoom,
  previousStatus,
  ROOMED,
  type ScheduleAccess,
  type StatusChange,
  waitingSince,
} from "@/src/lib/appointment-format";
import { VISIT_TYPE_LABELS } from "@/src/lib/encounter-format";
import { Badge, Notice } from "../clinical/ui";
import { CheckoutActions } from "./checkout-actions";
import { PaymentLinkPanel } from "./payment-link-panel";
import { ReadinessPills } from "./readiness-pills";
import { RoomSelector } from "./room-selector";
import { StatusActions } from "./status-actions";
import { StatusPill } from "./status-pill";
import { TelehealthBadge } from "./telehealth-badge";
import { WaitTimer } from "./wait-timer";

const NOTE_BUTTON =
  "rounded border border-teal-700 px-3 py-1 text-xs font-semibold text-teal-800 hover:bg-teal-50 disabled:cursor-not-allowed disabled:border-slate-300 disabled:text-slate-400 disabled:hover:bg-transparent";

export function AppointmentCard({
  appointment,
  access,
  loadedAt,
  busy,
  error,
  onChange,
  onChangeRoom,
  onCheckIn,
  onVerify,
  onFollowUp,
  onCollect,
  onWithdraw,
  onSimulate,
  onEdit,
  onCancel,
  onStartNote,
}: {
  appointment: AppointmentItem;
  access: ScheduleAccess;
  loadedAt: string;
  busy: boolean;
  error: string | null;
  onChange: (change: StatusChange, roomId?: string) => void;
  onChangeRoom: (roomId: string) => void;
  onCheckIn: () => void;
  onVerify: () => void;
  onFollowUp: () => void;
  onCollect: () => void;
  onWithdraw: () => void;
  onSimulate: () => void;
  onEdit: () => void;
  onCancel: () => void;
  onStartNote: () => void;
}) {
  const { patient, status, timeZone, roomNumber, isTelehealth } = appointment;
  const since = waitingSince(appointment);
  // Tied to the version on screen: any saved change closes the panel.
  const [panel, setPanel] = useState<{ kind: "advance" | "undo" | "room"; version: string } | null>(null);
  const open = panel?.version === appointment.updatedAt ? panel.kind : null;
  const show = (kind: "advance" | "undo" | "room") => setPanel({ kind, version: appointment.updatedAt });

  /** Rooming always asks for a room. So does reopening an old visit that never had one. */
  function change(step: StatusChange) {
    const previous = previousStatus(status, appointment.checkedInAt !== null, isTelehealth);
    if (!isTelehealth && step === "advance" && status === "CHECKED_IN") show("advance");
    else if (!isTelehealth && step === "undo" && !appointment.roomId && previous && needsRoom(previous)) show("undo");
    else onChange(step);
  }
  const closed = status === "CANCELLED" || status === "NO_SHOW";
  const time = formatTime(appointment.startTime, timeZone);

  return (
    <li
      aria-label={`${time}, ${patient.name}`}
      className={`flex flex-col gap-3 px-4 py-4 sm:flex-row sm:gap-5 ${closed ? "bg-slate-50" : ""} ${
        isTelehealth ? "border-l-4 border-l-indigo-600" : ""
      }`}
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
          {isTelehealth && <TelehealthBadge />}
          <span className="ml-auto flex flex-wrap items-center gap-1.5">
            {appointment.outsideHours && <Badge className="bg-orange-100 text-orange-900">⚠ Outside Clinic Hours</Badge>}
            {since && <WaitTimer since={since} checkedInAt={appointment.checkedInAt} loadedAt={loadedAt} />}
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
          {!isTelehealth && (
            <>
              <span aria-hidden>·</span>
              {access.canRoom && ROOMED.includes(status) ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => show("room")}
                  className="font-medium text-teal-700 hover:underline"
                >
                  Room: {roomNumber} (change)
                </button>
              ) : access.canManage && editMode(status) ? (
                <button type="button" disabled={busy} onClick={onEdit} className="font-medium text-teal-700 hover:underline">
                  {roomNumber ? `Room: ${roomNumber}` : "Plan a room"}
                </button>
              ) : (
                <span>{roomNumber ? `Room: ${roomNumber}` : "No room"}</span>
              )}
            </>
          )}
          {appointment.checkedInAt && (
            <>
              <span aria-hidden>·</span>
              <span>Checked in {formatTime(appointment.checkedInAt, timeZone)}</span>
            </>
          )}
        </p>
        <ReadinessPills appointment={appointment} />
        {appointment.cancellationReason && (
          <p className="mt-1 text-xs text-slate-600">Cancelled: {appointment.cancellationReason}</p>
        )}
        {status === "AWAITING_PAYMENT" && (
          <PaymentLinkPanel
            appointment={appointment}
            access={access}
            busy={busy}
            onWithdraw={onWithdraw}
            onSimulate={onSimulate}
          />
        )}
        {open && (
          <RoomSelector
            appointment={appointment}
            submitLabel={open === "advance" ? "Move to Room" : open === "undo" ? "Reopen in This Room" : "Change Room"}
            busy={busy}
            onChoose={(roomId) => (open === "room" ? onChangeRoom(roomId) : onChange(open, roomId))}
            onClose={() => setPanel(null)}
          />
        )}
        {status === "COMPLETED" && (
          <div className="mt-3">
            <CheckoutActions appointment={appointment} access={access} busy={busy} onFollowUp={onFollowUp} />
          </div>
        )}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <StatusActions
            appointment={appointment}
            access={access}
            disabled={busy}
            onChange={change}
            onCheckIn={onCheckIn}
            onVerify={onVerify}
            onCollect={onCollect}
            onEdit={onEdit}
            onCancel={onCancel}
          />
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
  appointment: { patient, noteId, hasNote, status, isTelehealth },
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
  const ready = canStartNote(status, isTelehealth);
  const isStart = canStartTelehealth(status, isTelehealth);
  return (
    <span className="flex items-center gap-2">
      {!ready && (
        <span className="text-xs text-slate-500">{isTelehealth ? "Confirm eligibility and payment first" : "Check in first"}</span>
      )}
      <button type="button" disabled={busy || !ready} onClick={onStart} className={NOTE_BUTTON}>
        {isStart ? "Start Telehealth Visit" : "Start SOAP Note"}
      </button>
    </span>
  );
}
