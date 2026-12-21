"use server";

// Schedule saves. Permissions are checked here and again inside each
// transaction. Actions return the day's fresh data instead of re-rendering the
// page, so a save never records an extra VIEW.
import { headers } from "next/headers";
import {
  type EditMode,
  mayVerify,
  type PatientChoice,
  type RoomChoice,
  type SavedDay,
  type ScheduleAccess,
  type ScheduleDay,
  type ScheduleQuery,
  type SlotWarnings,
  type StatusChange,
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
  changeRoom,
  changeStatus,
  checkSlot,
  getRoomChoices,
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
import { checkWithSandbox, getEligibilityInfo, saveEligibility } from "@/src/lib/eligibility";
import {
  checkInVisit,
  collectPayment,
  getCheckInInfo,
  getOpenBalances,
  getSimulatedPayment,
  withdrawLink,
} from "@/src/lib/front-desk-payments";
import { formatCents } from "@/src/lib/billing-format";
import { todayIn } from "@/src/lib/patient-format";
import { findPatientChoices, getOrganizationTimezone } from "@/src/lib/patients";
import type { CheckInInfo, EligibilityInfo, EligibilityResponse, OpenBalance } from "@/src/lib/payment-format";
import { parseCheckIn, parseCollect, parseEligibility } from "@/src/lib/payment-input";
import { getWebhookSecret, SIGNATURE_HEADER, signWebhook } from "@/src/lib/payment-webhook";

const NO_MANAGE = "You don't have permission to change the schedule.";
const NO_CHECK_IN = "Checking a patient in needs permission to manage the schedule and to take payments.";
const NO_ROOMING = "You don't have permission to room patients.";
const NO_ELIGIBILITY_CHECK = "You don't have permission to check eligibility.";
const NO_PAYMENTS = "You don't have permission to take payments.";
const NO_LINKS = "You don't have permission to manage payment links.";
const NO_NOTES = "You don't have permission to write visit notes.";
const STATUS_CHANGES: StatusChange[] = ["advance", "with-provider", "undo", "no-show", "cancel"];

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

const withRooming = <T>(run: (session: Session) => Promise<ActionResult<T>>) =>
  withAccess((access) => access.canRoom, NO_ROOMING, run);

/** The browser sends back the day and filters it is showing. */
async function shownDay(session: Session, query: ScheduleQuery) {
  return parseScheduleQuery(query ?? {}, todayIn(await getOrganizationTimezone(session.organizationId)));
}

/** A timed update of the day on screen. Not a new VIEW: the user already has it open. */
export async function refreshScheduleAction(query: ScheduleQuery): Promise<ActionResult<ScheduleDay>> {
  return withAccess(
    () => true,
    "You don't have permission to view the schedule.",
    async (session) => {
      const shown = await shownDay(session, query);
      return { ok: true, data: (await reloadDay(session, shown, shown.date)).day };
    },
  );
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
  roomId: string | null = null,
): Promise<ActionResult<SavedDay>> {
  // Rooming needs less than the other steps; changeStatus checks which one this is.
  return withRooming(async (session) => {
    if (!STATUS_CHANGES.includes(change)) return invalid({ form: "Unknown status change." });
    const cancellationReason = line(reason);
    if (cancellationReason && cancellationReason.length > 500) {
      return invalid({ form: "Cancellation reason must be 500 characters or fewer." });
    }
    await changeStatus(session, id, expectedUpdatedAt, change, cancellationReason, asUuid(roomId));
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

/** Start Visit on the Dashboard. Returns the note's address. */
export async function startVisitAction(id: string): Promise<ActionResult<string>> {
  return withAccess(
    (access) => access.canEditNotes,
    NO_NOTES,
    async (session) => ({ ok: true, data: await openOrStartNote(session, String(id)) }),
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
    const data = slot ? await checkSlot(session, slot, asUuid(formData.get("roomId")), asUuid(excludeId)) : [];
    return { ok: true, data };
  });
}

// ─── Rooms ──────────────────────────────────────────────────

export async function loadRoomChoicesAction(id: string): Promise<ActionResult<RoomChoice[]>> {
  return withRooming(async (session) => ({ ok: true, data: await getRoomChoices(session, id) }));
}

export async function changeRoomAction(
  query: ScheduleQuery,
  id: string,
  expectedUpdatedAt: string,
  roomId: string,
): Promise<ActionResult<SavedDay>> {
  return withRooming(async (session) => {
    await changeRoom(session, id, expectedUpdatedAt, asUuid(roomId));
    const shown = await shownDay(session, query);
    return { ok: true, data: await reloadDay(session, shown, shown.date), notice: "Room changed." };
  });
}

// ─── Check-in and payments ──────────────────────────────────

export async function loadCheckInAction(id: string): Promise<ActionResult<CheckInInfo>> {
  return withAccess(
    (access) => access.canCheckIn,
    NO_CHECK_IN,
    async (session) => ({ ok: true, data: await getCheckInInfo(session, String(id)) }),
  );
}

export async function checkInAction(
  query: ScheduleQuery,
  id: string,
  expectedUpdatedAt: string,
  formData: FormData,
): Promise<ActionResult<SavedDay>> {
  return withAccess(
    (access) => access.canCheckIn,
    NO_CHECK_IN,
    async (session) => {
      const parsed = parseCheckIn(formData);
      if (!parsed.ok) return invalid(parsed.errors);
      await checkInVisit(session, String(id), expectedUpdatedAt, parsed.input);
      const shown = await shownDay(session, query);
      const paid = parsed.input.copayCents + (parsed.input.balance?.amountCents ?? 0);
      const notice = `Checked in${paid > 0 ? ` and recorded ${formatCents(paid)}` : ""}. The patient is now ready for intake.`;
      return { ok: true, data: await reloadDay(session, shown, shown.date), notice };
    },
  );
}

export async function loadOpenBalancesAction(id: string): Promise<ActionResult<OpenBalance[]>> {
  return withAccess(
    (access) => access.canCollect,
    NO_PAYMENTS,
    async (session) => ({ ok: true, data: await getOpenBalances(session, id) }),
  );
}

export async function collectPaymentAction(
  query: ScheduleQuery,
  id: string,
  formData: FormData,
): Promise<ActionResult<SavedDay>> {
  return withAccess(
    (access) => access.canCollect,
    NO_PAYMENTS,
    async (session) => {
      const parsed = parseCollect(formData);
      if (!parsed.ok) return invalid(parsed.errors);
      await collectPayment(session, id, parsed.input);
      const shown = await shownDay(session, query);
      const notice = `Recorded a payment of ${formatCents(parsed.input.amountCents)}.`;
      return { ok: true, data: await reloadDay(session, shown, shown.date), notice };
    },
  );
}

// ─── Eligibility ────────────────────────────────────────────

const withVerifier = <T>(run: (session: Session) => Promise<ActionResult<T>>) =>
  // Nurses may check telehealth visits only: each call checks which kind this is.
  withAccess((access) => mayVerify(access), NO_ELIGIBILITY_CHECK, run);

export async function loadEligibilityAction(id: string): Promise<ActionResult<EligibilityInfo>> {
  return withVerifier(async (session) => ({ ok: true, data: await getEligibilityInfo(session, String(id)) }));
}

/** Runs the simulated EDI 270/271 check. Nothing is saved until staff apply it. */
export async function runSandboxCheckAction(id: string): Promise<ActionResult<EligibilityResponse>> {
  return withVerifier(async (session) => ({ ok: true, data: await checkWithSandbox(session, String(id)) }));
}

export async function saveEligibilityAction(
  query: ScheduleQuery,
  id: string,
  expectedUpdatedAt: string,
  formData: FormData,
): Promise<ActionResult<SavedDay>> {
  return withVerifier(async (session) => {
    const parsed = parseEligibility(formData);
    if (!parsed.ok) return invalid(parsed.errors);
    const { isTelehealth } = await saveEligibility(session, String(id), expectedUpdatedAt, parsed.input);
    const { copayCents } = parsed.input;
    const notice = !isTelehealth
      ? `Eligibility saved. ${copayCents > 0 ? `Expected copay: ${formatCents(copayCents)}.` : "Nothing is due."}`
      : copayCents === 0
        ? "Nothing due. The visit is confirmed."
        : "Payment link created. Copy it and send it to the patient.";
    const shown = await shownDay(session, query);
    return { ok: true, data: await reloadDay(session, shown, shown.date), notice };
  });
}

export async function withdrawLinkAction(
  query: ScheduleQuery,
  id: string,
  expectedUpdatedAt: string,
): Promise<ActionResult<SavedDay>> {
  return withAccess(
    (access) => access.canShareLinks,
    NO_LINKS,
    async (session) => {
      await withdrawLink(session, id, expectedUpdatedAt);
      const shown = await shownDay(session, query);
      const notice = "Payment link withdrawn. The visit is back to Pending Eligibility.";
      return { ok: true, data: await reloadDay(session, shown, shown.date), notice };
    },
  );
}

/** Development only. Sends a signed message to the real webhook address, as a payment provider would. */
export async function simulatePaymentAction(query: ScheduleQuery, id: string): Promise<ActionResult<SavedDay>> {
  return withAccess(
    (access) => access.canSimulatePayment,
    "Simulated payments work only in development.",
    async (session) => {
      const secret = getWebhookSecret();
      if (!secret) {
        return invalid({ form: "Set PAYMENT_WEBHOOK_SECRET in .env (openssl rand -hex 32), then restart the server." });
      }
      const data = { ...(await getSimulatedPayment(session, id)), currency: "usd" };
      const body = JSON.stringify({ type: "payment.succeeded", data });
      // Always this machine. Only the port comes from the request.
      const port = (await headers()).get("host")?.match(/:(\d{1,5})$/)?.[1] ?? "3001";
      const response = await fetch(`http://localhost:${port}/api/webhooks/payments`, {
        method: "POST",
        headers: { "Content-Type": "application/json", [SIGNATURE_HEADER]: signWebhook(body, secret) },
        body,
        cache: "no-store",
      });
      if (!response.ok) return invalid({ form: `The payment webhook answered ${response.status}. Nothing was marked as paid.` });
      const shown = await shownDay(session, query);
      const notice = `Webhook received: ${formatCents(data.amountCents)} paid.`;
      return { ok: true, data: await reloadDay(session, shown, shown.date), notice };
    },
  );
}
