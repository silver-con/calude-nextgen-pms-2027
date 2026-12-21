"use client";

import {
  type AppointmentItem,
  canCancel,
  canCheckIn,
  canCollectFor,
  canMarkNoShow,
  canSkipToProvider,
  canVerifyEligibility,
  editMode,
  isRoomingStep,
  mayVerify,
  nextStep,
  previousStatus,
  type ScheduleAccess,
  STATUS_LABELS,
  type StatusChange,
} from "@/src/lib/appointment-format";
import { SmallButton } from "../clinical/ui";

const MAIN_BUTTON =
  "rounded bg-teal-700 px-3 py-1 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50";

/** The next step as one main button, with the other steps this user may take beside it. */
export function StatusActions({
  appointment,
  access,
  disabled,
  onChange,
  onCheckIn,
  onVerify,
  onCollect,
  onEdit,
  onCancel,
}: {
  appointment: AppointmentItem;
  access: ScheduleAccess;
  disabled: boolean;
  onChange: (change: StatusChange) => void;
  onCheckIn: () => void;
  onVerify: () => void;
  onCollect: () => void;
  onEdit: () => void;
  onCancel: () => void;
}) {
  const { status, checkedInAt, hasNote, isTelehealth } = appointment;
  const { canManage, canRoom, canCollect } = access;
  const standby = canCheckIn(status, isTelehealth);
  const next = nextStep(status, isTelehealth);
  const previous = previousStatus(status, checkedInAt !== null, isTelehealth);
  const mode = editMode(status);
  // The database refuses to undo a check-in once a note is linked.
  const undoBlocked = status === "CHECKED_IN" && hasNote;
  const canMoveTo = (to: AppointmentItem["status"]) => canManage || (canRoom && isRoomingStep(status, to));

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {standby && access.canCheckIn && (
        <button type="button" disabled={disabled} onClick={onCheckIn} className={MAIN_BUTTON}>
          Check In
        </button>
      )}
      {next &&
        canMoveTo(next.to) &&
        (standby ? (
          <SmallButton disabled={disabled} onClick={() => onChange("advance")}>
            {next.label}
          </SmallButton>
        ) : (
          <button type="button" disabled={disabled} onClick={() => onChange("advance")} className={MAIN_BUTTON}>
            {next.label}
          </button>
        ))}
      {canManage && canSkipToProvider(status, isTelehealth) && (
        <SmallButton disabled={disabled} onClick={() => onChange("with-provider")}>
          With Provider
        </SmallButton>
      )}
      {mayVerify(access, isTelehealth) &&
        canVerifyEligibility(status, isTelehealth) &&
        (standby ? (
          <SmallButton disabled={disabled} onClick={onVerify}>
            Verify Eligibility & Copay
          </SmallButton>
        ) : (
          <button type="button" disabled={disabled} onClick={onVerify} className={MAIN_BUTTON}>
            Verify Eligibility & Copay
          </button>
        ))}
      {canCollect && canCollectFor(status, isTelehealth, appointment.isToday) && (
        <SmallButton disabled={disabled} onClick={onCollect}>
          Collect Payment
        </SmallButton>
      )}
      {previous && !undoBlocked && canMoveTo(previous) && (
        <SmallButton disabled={disabled} onClick={() => onChange("undo")}>
          Undo to {STATUS_LABELS[previous]}
        </SmallButton>
      )}
      {canManage && mode && (
        <SmallButton disabled={disabled} onClick={onEdit}>
          {mode === "reschedule" ? "Reschedule" : "Edit"}
        </SmallButton>
      )}
      {canManage && canMarkNoShow(status) && (
        <SmallButton disabled={disabled} onClick={() => onChange("no-show")}>
          No Show
        </SmallButton>
      )}
      {canManage && canCancel(status) && (
        <SmallButton tone="danger" disabled={disabled} onClick={onCancel}>
          Cancel
        </SmallButton>
      )}
    </div>
  );
}
