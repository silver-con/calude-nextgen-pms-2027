// Labels, pill colors, status steps and plain data shapes for the schedule.
// Safe to import from client components: no database access here.
import type { AppointmentStatus, VisitType } from "@/app/generated/prisma/enums";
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
  NEEDS_PROCEDURE: "Needs Procedure",
  PROCEDURE_DONE: "Procedure Done",
  COMPLETED: "Completed",
  NO_SHOW: "No Show",
  CANCELLED: "Cancelled",
};

export const STATUS_CLASS: Record<AppointmentStatus, string> = {
  PENDING_ELIGIBILITY: "bg-yellow-100 text-yellow-900",
  AWAITING_PAYMENT: "bg-orange-100 text-orange-900",
  SCHEDULED: "bg-slate-200 text-slate-800",
  CONFIRMED: "bg-blue-100 text-blue-800",
  CHECKED_IN: "bg-teal-100 text-teal-900",
  IN_ROOM: "bg-violet-100 text-violet-800",
  READY_FOR_PROVIDER: "bg-indigo-100 text-indigo-800",
  WITH_PROVIDER: "bg-amber-100 text-amber-900",
  NEEDS_PROCEDURE: "bg-fuchsia-100 text-fuchsia-900",
  PROCEDURE_DONE: "bg-cyan-100 text-cyan-900",
  COMPLETED: "bg-emerald-100 text-emerald-800",
  NO_SHOW: "bg-red-100 text-red-800",
  CANCELLED: "bg-slate-100 text-slate-500 line-through",
};

/** Lengths offered when booking. The database allows 5 to 480 minutes. */
export const DURATIONS = [15, 20, 30, 45, 60];

// ─── Status steps ───────────────────────────────────────────

/**
 * The one-click front-desk flow: where each status goes next, and the button's
 * label. The nurse and telehealth pre-visit statuses get their steps with
 * their own screens; here they can only be undone or closed.
 */
export const NEXT_STEP: Partial<Record<AppointmentStatus, { to: AppointmentStatus; label: string }>> = {
  SCHEDULED: { to: "CONFIRMED", label: "Confirm" },
  CONFIRMED: { to: "CHECKED_IN", label: "Check In" },
  CHECKED_IN: { to: "IN_ROOM", label: "Room" },
  IN_ROOM: { to: "WITH_PROVIDER", label: "With Provider" },
  WITH_PROVIDER: { to: "COMPLETED", label: "Complete" },
};

/** One step back. A cancelled visit returns to Checked In if the patient had arrived. */
export function previousStatus(status: AppointmentStatus, wasCheckedIn: boolean): AppointmentStatus | null {
  switch (status) {
    case "SCHEDULED":
    case "PENDING_ELIGIBILITY":
      return null;
    case "AWAITING_PAYMENT":
      return "PENDING_ELIGIBILITY";
    case "CONFIRMED":
    case "NO_SHOW":
      return "SCHEDULED";
    case "CHECKED_IN":
      return "CONFIRMED";
    case "IN_ROOM":
      return "CHECKED_IN";
    case "READY_FOR_PROVIDER":
    case "WITH_PROVIDER":
      return "IN_ROOM";
    case "NEEDS_PROCEDURE":
      return "WITH_PROVIDER";
    case "PROCEDURE_DONE":
      return "NEEDS_PROCEDURE";
    case "COMPLETED":
      return "WITH_PROVIDER";
    case "CANCELLED":
      return wasCheckedIn ? "CHECKED_IN" : "SCHEDULED";
  }
}

/** Telehealth visits only (database rule). */
export const TELEHEALTH_PRE_VISIT: AppointmentStatus[] = ["PENDING_ELIGIBILITY", "AWAITING_PAYMENT"];
const BEFORE_CHECK_IN: AppointmentStatus[] = [...TELEHEALTH_PRE_VISIT, "SCHEDULED", "CONFIRMED"];
const ROOMED: AppointmentStatus[] = [
  "IN_ROOM",
  "READY_FOR_PROVIDER",
  "WITH_PROVIDER",
  "NEEDS_PROCEDURE",
  "PROCEDURE_DONE",
];
const IN_CLINIC: AppointmentStatus[] = ["CHECKED_IN", ...ROOMED];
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
/** A note can be linked only after check-in. */
export const canStartNote = (status: AppointmentStatus) => IN_CLINIC.includes(status) || status === "COMPLETED";

export type StatusChange = "advance" | "undo" | "no-show" | "cancel";

// ─── Data sent to the browser ───────────────────────────────

/** The day and filters on screen. Empty ids mean "all". */
export type ScheduleQuery = { date: string; providerId: string; locationId: string };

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
  roomNumber: string | null;
  status: AppointmentStatus;
  checkedInAt: string | null;
  cancellationReason: string | null;
  updatedAt: string;
  patient: { id: string; name: string; mrn: string; age: string };
  provider: Option;
  location: Option;
  outsideHours: boolean;
  hasNote: boolean;
  /** The linked note, only when this user may open it. */
  noteId: string | null;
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

/** `shifts` is every provider's week at the locations this user may use. */
export type ScheduleDay = { date: string; appointments: AppointmentItem[]; hours: HoursItem[]; shifts: WeeklyShift[] };

/** Fresh data after a save. `savedDate` is the day the saved appointment is on. */
export type SavedDay = { day: ScheduleDay; savedDate: string };

export type PatientChoice = { id: string; name: string; mrn: string; dob: string; age: string };

export type SlotWarnings = string[];

export type ScheduleAccess = {
  canManage: boolean;
  canOpenChart: boolean;
  canViewNotes: boolean;
  canEditNotes: boolean;
};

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
