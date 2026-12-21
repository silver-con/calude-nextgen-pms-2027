// Checks schedule input before it reaches the database. The rules mirror the
// CHECK constraints in the appointment migration, so staff see a clear message
// instead of a database error.
import { VisitType } from "@/app/generated/prisma/enums";
import type { ScheduleQuery } from "./appointment-format";
import type { ClinicalErrors } from "./clinical-format";
import type { Parsed } from "./clinical-input";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const LOCAL_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Date and time are the clinic's wall clock; the location decides the time zone. */
export type SlotInput = {
  providerId: string;
  locationId: string;
  date: string;
  time: string;
  durationMinutes: number;
};
export type DetailsInput = { roomNumber: string | null; reasonForVisit: string };
export type RescheduleInput = SlotInput & DetailsInput & { visitType: VisitType };
export type BookingInput = RescheduleInput & { patientId: string };

export const asUuid = (value: unknown) => (typeof value === "string" && UUID.test(value) ? value.toLowerCase() : null);

export function isScheduleDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^2\d{3}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

/** Reads the day and filters. Anything unrecognized falls back to today and "all". */
export function parseScheduleQuery(
  query: { date?: unknown; providerId?: unknown; locationId?: unknown },
  today: string,
): ScheduleQuery {
  return {
    date: isScheduleDate(query.date) ? query.date : today,
    providerId: asUuid(query.providerId) ?? "",
    locationId: asUuid(query.locationId) ?? "",
  };
}

/** One line of text, trimmed, with repeated spaces removed. Empty becomes null. */
export function line(value: unknown): string | null {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ") || null : null;
}

function checkSlot(formData: FormData, errors: ClinicalErrors): SlotInput | null {
  const providerId = asUuid(formData.get("providerId"));
  if (!providerId) errors.providerId = "Choose a provider.";
  const locationId = asUuid(formData.get("locationId"));
  if (!locationId) errors.locationId = "Choose a location.";
  const date = formData.get("date");
  if (!isScheduleDate(date)) errors.date = "Enter a valid date.";
  const time = formData.get("time");
  const validTime = typeof time === "string" && LOCAL_TIME.test(time) ? time : null;
  if (!validTime) errors.time = "Enter a start time.";
  const duration = formData.get("durationMinutes");
  const durationMinutes = typeof duration === "string" && /^\d{1,3}$/.test(duration) ? Number(duration) : 0;
  if (durationMinutes < 5 || durationMinutes > 480) errors.durationMinutes = "Choose a duration.";
  if (!providerId || !locationId || !isScheduleDate(date) || !validTime || errors.durationMinutes) return null;
  return { providerId, locationId, date, time: validTime, durationMinutes };
}

/** The slot alone, or null while the form is still incomplete. */
export const parseSlot = (formData: FormData) => checkSlot(formData, {});

function checkDetails(formData: FormData, errors: ClinicalErrors): DetailsInput {
  const roomNumber = line(formData.get("roomNumber"));
  if (roomNumber && roomNumber.length > 50) errors.roomNumber = "Room must be 50 characters or fewer.";
  const reasonForVisit = line(formData.get("reasonForVisit"));
  if (!reasonForVisit) errors.reasonForVisit = "Reason for visit is required.";
  else if (reasonForVisit.length > 500) errors.reasonForVisit = "Reason for visit must be 500 characters or fewer.";
  return { roomNumber, reasonForVisit: reasonForVisit ?? "" };
}

const isClean = (errors: ClinicalErrors) => Object.keys(errors).length === 0;

export function parseDetails(formData: FormData): Parsed<DetailsInput> {
  const errors: ClinicalErrors = {};
  const input = checkDetails(formData, errors);
  return isClean(errors) ? { ok: true, input } : { ok: false, errors };
}

function checkReschedule(formData: FormData, errors: ClinicalErrors): RescheduleInput | null {
  const slot = checkSlot(formData, errors);
  const details = checkDetails(formData, errors);
  const visitType = Object.values(VisitType).find((value) => value === formData.get("visitType"));
  if (!visitType) errors.visitType = "Choose a visit type.";
  return slot && visitType ? { ...slot, ...details, visitType } : null;
}

export function parseReschedule(formData: FormData): Parsed<RescheduleInput> {
  const errors: ClinicalErrors = {};
  const input = checkReschedule(formData, errors);
  return input && isClean(errors) ? { ok: true, input } : { ok: false, errors };
}

export function parseBooking(formData: FormData): Parsed<BookingInput> {
  const errors: ClinicalErrors = {};
  const patientId = asUuid(formData.get("patientId"));
  if (!patientId) errors.patientId = "Choose a patient from the search results.";
  const input = checkReschedule(formData, errors);
  return input && patientId && isClean(errors) ? { ok: true, input: { ...input, patientId } } : { ok: false, errors };
}
