"use client";

import {
  type AppointmentItem,
  canCancel,
  canMarkNoShow,
  editMode,
  NEXT_STEP,
  previousStatus,
  STATUS_LABELS,
  type StatusChange,
} from "@/src/lib/appointment-format";
import { SmallButton } from "../clinical/ui";

/** The next step as one main button, with undo, edit, no-show and cancel beside it. */
export function StatusActions({
  appointment,
  disabled,
  onChange,
  onEdit,
  onCancel,
}: {
  appointment: AppointmentItem;
  disabled: boolean;
  onChange: (change: StatusChange) => void;
  onEdit: () => void;
  onCancel: () => void;
}) {
  const { status, checkedInAt, hasNote } = appointment;
  const next = NEXT_STEP[status];
  const previous = previousStatus(status, checkedInAt !== null);
  const mode = editMode(status);
  // The database refuses to undo a check-in once a note is linked.
  const undoBlocked = status === "CHECKED_IN" && hasNote;

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {next && (
        <button
          type="button"
          disabled={disabled}
          onClick={() => onChange("advance")}
          className="rounded bg-teal-700 px-3 py-1 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
        >
          {next.label}
        </button>
      )}
      {previous && !undoBlocked && (
        <SmallButton disabled={disabled} onClick={() => onChange("undo")}>
          Undo to {STATUS_LABELS[previous]}
        </SmallButton>
      )}
      {mode && (
        <SmallButton disabled={disabled} onClick={onEdit}>
          {mode === "reschedule" ? "Reschedule" : "Edit"}
        </SmallButton>
      )}
      {canMarkNoShow(status) && (
        <SmallButton disabled={disabled} onClick={() => onChange("no-show")}>
          No Show
        </SmallButton>
      )}
      {canCancel(status) && (
        <SmallButton tone="danger" disabled={disabled} onClick={onCancel}>
          Cancel
        </SmallButton>
      )}
    </div>
  );
}
