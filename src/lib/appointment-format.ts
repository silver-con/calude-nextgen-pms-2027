// Labels, pill colors, status steps and plain data shapes for the schedule.
// Safe to import from client components: no database access here.
import type { AppointmentStatus, EligibilityStatus, RoomType, VisitType } from "@/app/generated/prisma/enums";
import type { Option } from "./encounter-format";

export const STATUS_LABELS: Record<AppointmentStatus, string> = {
  PENDING_ELIGIBILITY: "Pending Eligibility",
  AWAITING_PAYMENT: "Awaiting Payment",
  SCHEDULED: "Scheduled",
  CONFIRMED: "Confirmed",
  CHECKED_IN: "Checked In",
  IN_ROOM: "In Room",
  READY_FOR_PROVIDER: "Ready for Provider",
  WITH_PROVIDER: "With Provider",
  NEEDS_PROCEDURE: "Procedure Needed",
  PROCEDURE_DONE: "Procedure Done",
  COMPLETED: "Completed",
  NO_SHOW: "No Show",
  CANCELLED: "Cancelled",
};

// One color language for the Schedule, Nurse Station and Dashboard. Solid: staff
// are with the patient, or someone must act now. Tinted: waiting or done.
export const TONES = {
  slate: "bg-slate-200 text-slate-800",
  amber: "bg-amber-100 text-amber-900",
  indigo: "bg-indigo-100 text-indigo-900",
  indigoSolid: "bg-indigo-700 text-white",
  sky: "bg-sky-100 text-sky-900",
  blueSolid: "bg-blue-700 text-white",
  emerald: "bg-emerald-100 text-emerald-900",
  emeraldSolid: "bg-emerald-700 text-white",
  tealSolid: "bg-teal-700 text-white",
  red: "bg-red-100 text-red-800",
  redSolid: "bg-red-700 text-white",
  purpleSolid: "bg-purple-700 text-white",
  mint: "bg-green-50 text-green-800 ring-1 ring-green-300 ring-inset",
  gray: "bg-slate-100 text-slate-600",
};

export const STATUS_CLASS: Record<AppointmentStatus, string> = {
  PENDING_ELIGIBILITY: TONES.amber,
  AWAITING_PAYMENT: TONES.indigo,
  SCHEDULED: TONES.slate,
  CONFIRMED: TONES.emerald,
  CHECKED_IN: TONES.sky,
  IN_ROOM: TONES.blueSolid,
  READY_FOR_PROVIDER: TONES.emeraldSolid,
  WITH_PROVIDER: TONES.tealSolid,
  NEEDS_PROCEDURE: TONES.redSolid,
  PROCEDURE_DONE: TONES.purpleSolid,
  COMPLETED: TONES.mint,
  NO_SHOW: TONES.gray,
  CANCELLED: `${TONES.gray} line-through`,
};

export const ELIGIBILITY_LABELS: Record<EligibilityStatus, string> = {
  VERIFIED: "Eligibility Verified",
  SELF_PAY: "Self-Pay",
};

/** Lengths offered when booking. The database allows 5 to 480 minutes. */
export const DURATIONS = [15, 20, 30, 45, 60];

// ─── Status steps ───────────────────────────────────────────

type Step = { to: AppointmentStatus; label: string };
const NEXT_STEP: Partial<Record<AppointmentStatus, Step>> = {
  SCHEDULED: { to: "CONFIRMED", label: "Confirm" },
  CHECKED_IN: { to: "IN_ROOM", label: "Start Intake" },
  IN_ROOM: { to: "READY_FOR_PROVIDER", label: "Ready for Doctor" },
  READY_FOR_PROVIDER: { to: "WITH_PROVIDER", label: "With Provider" },
  PROCEDURE_DONE: { to: "WITH_PROVIDER", label: "With Provider" },
  WITH_PROVIDER: { to: "COMPLETED", label: "Complete" },
};

/**
 * The one-click flow: where a visit goes next, and the button's label.
 * Check-in is not a one-click step: see canCheckIn. Telehealth visits are
 * confirmed by the eligibility step or a paid link, start straight from
 * Confirmed (see canStartTelehealth) and skip the room. Needs Procedure has no step: completing or cancelling the
 * nurse's tasks moves the visit on.
 */
export function nextStep(status: AppointmentStatus, isTelehealth: boolean): Step | null {
  if (isTelehealth && status === "SCHEDULED") return null;
  if (isTelehealth && status === "CHECKED_IN") return NEXT_STEP.IN_ROOM!;
  return NEXT_STEP[status] ?? null;
}

/** Standby: in-clinic visits the front desk hasn't cleared and checked in yet. */
export const canCheckIn = (status: AppointmentStatus, isTelehealth: boolean) =>
  !isTelehealth && (status === "SCHEDULED" || status === "CONFIRMED");

/** A confirmed telehealth visit has no check-in or room: starting its note starts the visit. */
export const canStartTelehealth = (status: AppointmentStatus, isTelehealth: boolean) =>
  isTelehealth && status === "CONFIRMED";

/** Vitals count for a visit from the minute of check-in, because the vitals form has no seconds. */
export const intakeStart = (checkedInAt: Date) => new Date(Math.floor(checkedInAt.getTime() / 60_000) * 60_000);

/** The provider can walk in before anyone marks the patient ready. */
export const canSkipToProvider = (status: AppointmentStatus, isTelehealth: boolean) =>
  status === (isTelehealth ? "CHECKED_IN" : "IN_ROOM");

/**
 * One step back. A cancelled visit returns to Checked In if the patient had
 * arrived. An unpaid link is withdrawn instead of undone, so Awaiting Payment
 * has no step back here. Neither has Procedure Done: completed tasks are final.
 */
export function previousStatus(
  status: AppointmentStatus,
  wasCheckedIn: boolean,
  isTelehealth: boolean,
): AppointmentStatus | null {
  const start = isTelehealth ? "PENDING_ELIGIBILITY" : "SCHEDULED";
  switch (status) {
    case "SCHEDULED":
    case "PENDING_ELIGIBILITY":
    case "AWAITING_PAYMENT":
    case "PROCEDURE_DONE":
      return null;
    case "CONFIRMED":
    case "NO_SHOW":
      return start;
    case "CHECKED_IN":
      return "CONFIRMED";
    case "IN_ROOM":
      return "CHECKED_IN";
    case "READY_FOR_PROVIDER":
    case "WITH_PROVIDER":
      return isTelehealth ? "CHECKED_IN" : "IN_ROOM";
    case "NEEDS_PROCEDURE":
      return "WITH_PROVIDER";
    case "COMPLETED":
      return "WITH_PROVIDER";
    case "CANCELLED":
      return wasCheckedIn ? "CHECKED_IN" : start;
  }
}

const INTAKE: AppointmentStatus[] = ["CHECKED_IN", "IN_ROOM", "READY_FOR_PROVIDER"];
/** Moving a patient between check-in, a room and ready is also open to staff with rooming.manage. */
export const isRoomingStep = (from: AppointmentStatus, to: AppointmentStatus) =>
  from !== to && INTAKE.includes(from) && INTAKE.includes(to);

/** In-clinic visits until check-in. Telehealth visits until the check moves them on. */
export const canVerifyEligibility = (status: AppointmentStatus, isTelehealth: boolean) =>
  isTelehealth ? status === "PENDING_ELIGIBILITY" || status === "SCHEDULED" : canCheckIn(status, isTelehealth);

/** Nurses may check telehealth visits only. */
export const mayVerify = (access: ScheduleAccess, isTelehealth = true) =>
  access.canVerify || (isTelehealth && access.canVerifyTelehealth);

/** Until the end of the day at checkout. Telehealth visits pay by link instead. */
export const canCollectFor = (status: AppointmentStatus, isTelehealth: boolean, isToday: boolean) =>
  !isTelehealth && (editMode(status) !== null || (status === "COMPLETED" && isToday));

/** Telehealth visits only (database rule). */
export const TELEHEALTH_PRE_VISIT: AppointmentStatus[] = ["PENDING_ELIGIBILITY", "AWAITING_PAYMENT"];
const BEFORE_CHECK_IN: AppointmentStatus[] = [...TELEHEALTH_PRE_VISIT, "SCHEDULED", "CONFIRMED"];
/** The patient is in a room, or somewhere in the clinic with the room held. */
export const ROOMED: AppointmentStatus[] = [
  "IN_ROOM",
  "READY_FOR_PROVIDER",
  "WITH_PROVIDER",
  "NEEDS_PROCEDURE",
  "PROCEDURE_DONE",
];
export const CLOSED_STATUSES: AppointmentStatus[] = ["COMPLETED", "NO_SHOW", "CANCELLED"];
export const IN_CLINIC: AppointmentStatus[] = ["CHECKED_IN", ...ROOMED];
/** The nurse can be sent a patient who is in a room and not already waiting for one. */
export const canSendToNurse = (status: AppointmentStatus, isTelehealth: boolean) =>
  !isTelehealth && ROOMED.includes(status) && status !== "NEEDS_PROCEDURE";
/** In-clinic visits need a room in these (database rule). Telehealth visits never do. */
export const needsRoom = (status: AppointmentStatus) => ROOMED.includes(status) || status === "COMPLETED";

/** "reschedule": everything but the patient. "details": only the room and reason. */
export type EditMode = "reschedule" | "details";

export function editMode(status: AppointmentStatus): EditMode | null {
  if (BEFORE_CHECK_IN.includes(status)) return "reschedule";
  return IN_CLINIC.includes(status) ? "details" : null;
}

export const canMarkNoShow = (status: AppointmentStatus) => BEFORE_CHECK_IN.includes(status);
export const canCancel = (status: AppointmentStatus) => editMode(status) !== null;
/** A note can be linked only after check-in. Starting a confirmed telehealth visit checks it in. */
export const canStartNote = (status: AppointmentStatus, isTelehealth: boolean) =>
  IN_CLINIC.includes(status) || status === "COMPLETED" || canStartTelehealth(status, isTelehealth);

export type StatusChange = "advance" | "with-provider" | "undo" | "no-show" | "cancel";

// ─── Data sent to the browser ───────────────────────────────

/** The day and filters on screen. Empty ids mean "all". */
export type ScheduleQuery = { date: string; providerId: string; locationId: string };

export type LocationOption = Option & { isTelehealth: boolean };
export type RoomOption = { id: string; locationId: string; name: string };
/** `occupiedBy` names the providers of the visits in the room right now. */
export type RoomChoice = { id: string; name: string; roomType: RoomType; occupiedBy: string[] };
/** `path` holds the secret token, so it is null for staff who may not share the link. */
export type PaymentLink = { path: string | null; amountCents: number; expiresAt: string | null; isExpired: boolean };

export type EligibilityCheck = {
  checkedAt: string;
  checkedBy: string;
  expectedCopayCents: number | null;
  /** The sandbox answer's trace number. Null for a manual check. */
  sandboxTrace: string | null;
};

export type VisitReadiness = { pastBalanceCents: number; missingCard: boolean; priorAuthPending: boolean };

export type AppointmentItem = {
  id: string;
  startTime: string;
  endTime: string;
  /** Clinic wall-clock start, YYYY-MM-DD and HH:mm in the location's time zone. */
  date: string;
  time: string;
  timeZone: string;
  durationMinutes: number;
  visitType: VisitType;
  reasonForVisit: string;
  /** By visit type or by location (same rule as the database). */
  isTelehealth: boolean;
  roomId: string | null;
  roomNumber: string | null;
  /** Everything paid at this visit so far, including older balances. */
  paidCents: number;
  /** What is left of the expected copay. 0 when nothing is due, or the user may not see it. */
  copayDueCents: number;
  /** The unpaid telehealth payment link. */
  paymentLink: PaymentLink | null;
  status: AppointmentStatus;
  checkedInAt: string | null;
  /** When it reached its current status. */
  statusChangedAt: string | null;
  eligibilityStatus: EligibilityStatus | null;
  eligibility: EligibilityCheck | null;
  readiness: VisitReadiness;
  cancellationReason: string | null;
  updatedAt: string;
  /** Whether the visit is today at its own location. */
  isToday: boolean;
  patient: PatientChoice;
  provider: Option;
  location: LocationOption;
  outsideHours: boolean;
  hasNote: boolean;
  /** The linked note, only when this user may open it. */
  noteId: string | null;
  isNoteSigned: boolean;
  /** The two handouts, only when this user may open them. */
  summaryHref: string | null;
  receiptHref: string | null;
};

export type HoursItem = { id: string; providerId: string; provider: string; location: string; start: string; end: string };

/** One weekly shift. `dayOfWeek` is 0 for Sunday; times are the location's wall clock. */
export type WeeklyShift = {
  providerId: string;
  locationId: string;
  location: string;
  dayOfWeek: number;
  start: string;
  end: string;
};

/** `shifts` and `rooms` (active ones) cover all the locations this user may use. */
export type ScheduleDay = {
  date: string;
  appointments: AppointmentItem[];
  hours: HoursItem[];
  shifts: WeeklyShift[];
  rooms: RoomOption[];
  /** The rooms right now. Null on any day but today. */
  board: RoomCard[] | null;
  loadedAt: string;
};

/** A room and everyone in it, whichever day or provider the list shows. */
export type RoomCard = {
  id: string;
  name: string;
  roomType: RoomType;
  location: Option;
  visits: { id: string; patient: string; provider: string; status: AppointmentStatus; since: string | null }[];
};

/** Fresh data after a save. `savedDate` is the day the saved appointment is on. */
export type SavedDay = { day: ScheduleDay; savedDate: string };

export type PatientChoice = { id: string; name: string; mrn: string; dob: string; age: string };

export type SlotWarnings = string[];

export type ScheduleAccess = {
  canManage: boolean;
  /** Clear a patient at the front desk and check them in. */
  canCheckIn: boolean;
  /** Room patients. */
  canRoom: boolean;
  /** Check eligibility and set the expected copay. */
  canVerify: boolean;
  /** The same, for telehealth visits only. */
  canVerifyTelehealth: boolean;
  /** Take front-desk payments. */
  canCollect: boolean;
  /** Copy and withdraw payment links. */
  canShareLinks: boolean;
  /** Development sign-in only. */
  canSimulatePayment: boolean;
  canOpenChart: boolean;
  canViewNotes: boolean;
  canEditNotes: boolean;
  /** Open After-Visit Summaries. */
  canPrintSummary: boolean;
  canViewBilling: boolean;
};

// ─── Wait timers ────────────────────────────────────────────

const TIMED: AppointmentStatus[] = ["CHECKED_IN", "IN_ROOM", "READY_FOR_PROVIDER", "WITH_PROVIDER", "NEEDS_PROCEDURE"];
export const WAIT_AMBER_MINUTES = 15;
export const WAIT_RED_MINUTES = 25;

/** When the current step began, for visits with a timer. */
export function waitingSince(visit: { status: AppointmentStatus; checkedInAt: string | null; statusChangedAt: string | null }) {
  if (!TIMED.includes(visit.status)) return null;
  // Undoing a room returns the patient to the lobby, where they have waited since check-in.
  return visit.status === "CHECKED_IN" ? visit.checkedInAt : (visit.statusChangedAt ?? visit.checkedInAt);
}

/** Minutes as "12m", "1h 5m" or "2d". */
export function formatElapsed(minutes: number): string {
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
  return `${Math.floor(minutes / (24 * 60))}d`;
}

// ─── Dates and times ────────────────────────────────────────

/** Adds days to a YYYY-MM-DD date. */
export function addDays(date: string, days: number): string {
  const result = new Date(`${date}T00:00:00Z`);
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().slice(0, 10);
}

/** YYYY-MM-DD as "Monday, December 21, 2026". */
export function formatLongDate(date: string): string {
  return new Intl.DateTimeFormat("en-US", { dateStyle: "full", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
}

/** An ISO time as "9:10 AM". */
export function formatTime(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" }).format(new Date(iso));
}

/** "08:30" as "8:30 AM". */
export const formatLocalTime = (time: string) => formatTime(`2000-01-01T${time}:00Z`, "UTC");

export function scheduleHref({ date, providerId, locationId }: Partial<ScheduleQuery>): string {
  const query = new URLSearchParams();
  if (date) query.set("date", date);
  if (providerId) query.set("provider", providerId);
  // "all" is spelled out, because staff limited to certain locations otherwise
  // open on their default one.
  if (locationId !== undefined) query.set("location", locationId || "all");
  const text = query.toString();
  return text ? `/schedule?${text}` : "/schedule";
}
