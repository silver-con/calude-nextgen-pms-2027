"use server";

// Schedule saves. Permissions are checked here and again inside each
// transaction. Actions return the day's fresh data instead of re-rendering the
// page, so a save never records an extra VIEW.
import type {
  EditMode,
  PatientChoice,
  SavedDay,
  ScheduleAccess,
  ScheduleQuery,
  SlotWarnings,
  StatusChange,
} from "@/src/lib/appointment-format";
import {
  asUuid,
  line,
  parseBooking,
  parseDetails,
  parseReschedule,
  parseScheduleQuery,
  parseSlot,
} from "@/src/lib/appointment-input";
import {
  bookAppointment,
  changeStatus,
  checkSlot,
  getScheduleAccess,
  openOrStartNote,
  reloadDay,
  rescheduleAppointment,
  updateDetails,
  VIEW_SCHEDULE,
} from "@/src/lib/appointments";
import { ForbiddenError, getCurrentSession, getEffectivePermissions, type Session } from "@/src/lib/auth";
import { ClinicalInputError } from "@/src/lib/clinical";
import type { ActionResult, ClinicalErrors } from "@/src/lib/clinical-format";
import { todayIn } from "@/src/lib/patient-format";
import { findPatientChoices, getOrganizationTimezone } from "@/src/lib/patients";

const NO_MANAGE = "You don't have permission to change the schedule.";
const NO_NOTES = "You don't have permission to write visit notes.";
const STATUS_CHANGES: StatusChange[] = ["advance", "undo", "no-show", "cancel"];

const invalid = (errors: ClinicalErrors) =>
  ({ ok: false, errors: { form: "Please fix the highlighted fields.", ...errors } }) as const;

async function withAccess<T>(
  allowed: (access: ScheduleAccess) => boolean,
  refusal: string,
  run: (session: Session) => Promise<ActionResult<T>>,
): Promise<ActionResult<T>> {
  const fail = (form: string): ActionResult<T> => ({ ok: false, errors: { form } });
  const session = await getCurrentSession();
  if (!session) return fail("You are not signed in.");
  const permissions = await getEffectivePermissions(session.userId, session.organizationId);
  if (!permissions.has(VIEW_SCHEDULE) || !allowed(getScheduleAccess(permissions))) return fail(refusal);

  try {
    return await run(session);
  } catch (error) {
    if (error instanceof ClinicalInputError) {
      const errors: ClinicalErrors = { form: error.message };
      if (error.field !== "form") errors[error.field] = error.message;
      return { ok: false, errors };
    }
    if (error instanceof ForbiddenError) return fail(refusal);
    console.error("Schedule action failed:", error);
    return fail("Couldn't save the change. Please try again.");
  }
}

const withManager = <T>(run: (session: Session) => Promise<ActionResult<T>>) =>
  withAccess((access) => access.canManage, NO_MANAGE, run);

/** The browser sends back the day and filters it is showing. */
async function shownDay(session: Session, query: ScheduleQuery) {
  return parseScheduleQuery(query ?? {}, todayIn(await getOrganizationTimezone(session.organizationId)));
}

export async function bookAppointmentAction(
  query: ScheduleQuery,
  formData: FormData,
): Promise<ActionResult<SavedDay>> {
  return withManager(async (session) => {
    const parsed = parseBooking(formData);
    if (!parsed.ok) return invalid(parsed.errors);
    const { savedDate, notice } = await bookAppointment(session, parsed.input);
    return { ok: true, data: await reloadDay(session, await shownDay(session, query), savedDate), notice };
  });
}

export async function updateAppointmentAction(
  query: ScheduleQuery,
  id: string,
  expectedUpdatedAt: string,
  mode: EditMode,
  formData: FormData,
): Promise<ActionResult<SavedDay>> {
  return withManager(async (session) => {
    const shown = await shownDay(session, query);
    if (mode === "details") {
      const parsed = parseDetails(formData);
      if (!parsed.ok) return invalid(parsed.errors);
      await updateDetails(session, id, expectedUpdatedAt, parsed.input);
      return { ok: true, data: await reloadDay(session, shown, shown.date), notice: "Appointment updated." };
    }
    const parsed = parseReschedule(formData);
    if (!parsed.ok) return invalid(parsed.errors);
    const { savedDate, notice } = await rescheduleAppointment(session, id, expectedUpdatedAt, parsed.input);
    return { ok: true, data: await reloadDay(session, shown, savedDate), notice };
  });
}

export async function changeStatusAction(
  query: ScheduleQuery,
  id: string,
  expectedUpdatedAt: string,
  change: StatusChange,
  reason = "",
): Promise<ActionResult<SavedDay>> {
  return withManager(async (session) => {
    if (!STATUS_CHANGES.includes(change)) return invalid({ form: "Unknown status change." });
    const cancellationReason = line(reason);
    if (cancellationReason && cancellationReason.length > 500) {
      return invalid({ form: "Cancellation reason must be 500 characters or fewer." });
    }
    await changeStatus(session, id, expectedUpdatedAt, change, cancellationReason);
    const shown = await shownDay(session, query);
    return { ok: true, data: await reloadDay(session, shown, shown.date) };
  });
}

/** Returns the note's address, and the day so the card is current when the user comes back. */
export async function openOrStartNoteAction(
  query: ScheduleQuery,
  id: string,
): Promise<ActionResult<{ href: string; saved: SavedDay }>> {
  return withAccess(
    (access) => access.canEditNotes,
    NO_NOTES,
    async (session) => {
      const href = await openOrStartNote(session, id);
      const shown = await shownDay(session, query);
      return { ok: true, data: { href, saved: await reloadDay(session, shown, shown.date) } };
    },
  );
}

export async function findPatientsAction(text: string): Promise<ActionResult<PatientChoice[]>> {
  return withManager(async (session) => ({
    ok: true,
    data: typeof text === "string" ? await findPatientChoices(session, text) : [],
  }));
}

/** Room and clinic-hours warnings for the form. Empty until the form has a full time slot. */
export async function checkSlotAction(formData: FormData, excludeId: string | null): Promise<ActionResult<SlotWarnings>> {
  return withManager(async (session) => {
    const slot = parseSlot(formData);
    const data = slot ? await checkSlot(session, slot, line(formData.get("roomNumber")), asUuid(excludeId)) : [];
    return { ok: true, data };
  });
}
