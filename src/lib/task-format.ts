// Labels and plain data shapes for nurse tasks and the Nurse Station. Safe to
// import from client components: no database access here.
import type {
  AppointmentStatus,
  EncounterTaskStatus,
  EncounterTaskType,
  TaskPriority,
  VisitType,
} from "@/app/generated/prisma/enums";
import type { LocationOption, RoomCard } from "./appointment-format";

/** Any one of these opens the Nurse Station. */
export const NURSE_STATION_PERMISSIONS = ["clinical.record", "tasks.complete"] as const;

export const TASK_TYPE_LABELS: Record<EncounterTaskType, string> = {
  PROCEDURE: "Procedure",
  INJECTION: "Injection",
  LAB_DRAW: "Lab draw",
  VITALS_RECHECK: "Vitals recheck",
  PATIENT_EDUCATION: "Patient education",
};

export const PRIORITY_LABELS: Record<TaskPriority, string> = { ROUTINE: "Routine", STAT: "STAT" };

export const TASK_STATUS_LABELS: Record<EncounterTaskStatus, string> = {
  PENDING: "Pending",
  IN_PROGRESS: "In progress",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};

export const TASK_STATUS_CLASS: Record<EncounterTaskStatus, string> = {
  PENDING: "bg-red-100 text-red-800",
  IN_PROGRESS: "bg-amber-100 text-amber-900",
  COMPLETED: "bg-emerald-100 text-emerald-800",
  CANCELLED: "bg-slate-100 text-slate-600",
};

/** An open task stops its note from being signed (database rule). */
export const OPEN_TASK: EncounterTaskStatus[] = ["PENDING", "IN_PROGRESS"];
export const isOpenTask = ({ status }: { status: EncounterTaskStatus }) => OPEN_TASK.includes(status);

/** Why the note is locked, naming what is still open. */
export function openTasksText(tasks: { title: string }[]): string {
  const names = tasks.map(({ title }) => `"${title}"`).join(", ");
  return tasks.length === 1
    ? `${names} is still pending with the nurse. It must be completed or cancelled first.`
    : `${tasks.length} tasks are still pending with the nurse: ${names}. They must be completed or cancelled first.`;
}

// ─── Data sent to the browser ───────────────────────────────

export type TaskItem = {
  id: string;
  taskType: EncounterTaskType;
  title: string;
  instructions: string | null;
  priority: TaskPriority;
  status: EncounterTaskStatus;
  orderedBy: string;
  orderedAt: string;
  completedBy: string | null;
  completedAt: string | null;
  completionNotes: string | null;
};

/** A note's tasks, and the visit they belong to when the note has one. */
export type NoteTasks = {
  tasks: TaskItem[];
  visit: { status: AppointmentStatus; roomNumber: string | null; canSend: boolean } | null;
};

export type NurseVisit = {
  id: string;
  startTime: string;
  timeZone: string;
  /** Set when the visit is not from today, as YYYY-MM-DD. */
  otherDay: string | null;
  visitType: VisitType;
  isTelehealth: boolean;
  reasonForVisit: string;
  status: AppointmentStatus;
  /** Before rooming, the planned room. */
  roomId: string | null;
  /** Null until the patient is in it. */
  roomNumber: string | null;
  checkedInAt: string | null;
  statusChangedAt: string | null;
  /** Any vitals taken since check-in. */
  hasVitals: boolean;
  updatedAt: string;
  patient: { id: string; name: string; mrn: string; age: string };
  provider: string;
  location: LocationOption;
};

export type NurseTask = Pick<TaskItem, "id" | "taskType" | "title" | "instructions" | "priority" | "orderedBy" | "orderedAt"> & {
  timeZone: string;
  otherDay: string | null;
  locationId: string;
  patient: { id: string; name: string; mrn: string };
  assignedTo: string | null;
  /** The visit's status and room now. Null when the note has no appointment. */
  visit: { status: AppointmentStatus; roomNumber: string | null } | null;
};

export type NurseStation = {
  loadedAt: string;
  timeZone: string;
  /** The user's own locations. */
  locations: LocationOption[];
  tasks: NurseTask[];
  /** Null when the user may not see the schedule. */
  visits: NurseVisit[] | null;
  /** Every active room and who is in it. Null when the user may not see the schedule. */
  board: RoomCard[] | null;
};

export type NurseAccess = { canComplete: boolean; canRoom: boolean; canManage: boolean; canOpenChart: boolean };
