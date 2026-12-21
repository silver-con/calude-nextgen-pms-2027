// Checks the location, operating hours and shift forms before they reach the
// database. The rules mirror the CHECK constraints in the migrations.
import { LocationType, RoomType } from "@/app/generated/prisma/enums";
import { asUuid, line } from "./appointment-input";
import type { ClinicalErrors } from "./clinical-format";
import type { Parsed } from "./clinical-input";
import { DAYS, type HoursDay, type LocationFields } from "./location-format";
import { formatPhone, US_STATES } from "./patient-format";

const LOCAL_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

const isClean = (errors: ClinicalErrors) => Object.keys(errors).length === 0;

/** NPIs end in a Luhn check digit, calculated with the prefix 80840. */
export function isNpi(value: string): boolean {
  if (!/^\d{10}$/.test(value)) return false;
  const sum = [...`80840${value}`].reverse().reduce((total, char, index) => {
    const digit = Number(char) * (index % 2 === 1 ? 2 : 1);
    return total + (digit > 9 ? digit - 9 : digit);
  }, 0);
  return sum % 10 === 0;
}

function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return value.length <= 64;
  } catch {
    return false;
  }
}

export function parseLocation(formData: FormData): Parsed<LocationFields> {
  const errors: ClinicalErrors = {};
  const text = (name: string, label: string, max: number) => {
    const value = line(formData.get(name));
    if (value && value.length > max) errors[name] = `${label} must be ${max} characters or fewer.`;
    return value;
  };

  const name = text("name", "Name", 200);
  if (!name) errors.name = "Name is required.";
  const type = Object.values(LocationType).find((value) => value === formData.get("type"));
  if (!type) errors.type = "Choose a type.";
  const npi = line(formData.get("npi"));
  if (npi && !isNpi(npi)) errors.npi = "Enter a valid 10-digit NPI.";
  const addressLine1 = text("addressLine1", "Street address", 200);
  const addressLine2 = text("addressLine2", "Suite or unit", 200);
  const city = text("city", "City", 100);
  const state = line(formData.get("state"));
  if (state && !US_STATES.includes(state)) errors.state = "Choose a state.";
  const postalCode = line(formData.get("postalCode"));
  if (postalCode && !/^\d{5}(-\d{4})?$/.test(postalCode)) {
    errors.postalCode = "Enter a ZIP code like 75070 or 75070-1234.";
  }
  const phoneText = line(formData.get("phone"));
  const digits = phoneText?.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "") ?? "";
  if (phoneText && (digits.length !== 10 || /[a-z]/i.test(phoneText))) {
    errors.phone = "Phone must be a 10-digit US phone number.";
  }
  const timezone = line(formData.get("timezone"));
  if (timezone && !isTimeZone(timezone)) errors.timezone = "Choose a time zone from the list.";

  if (!name || !type || !isClean(errors)) return { ok: false, errors };
  return {
    ok: true,
    input: {
      name,
      type,
      npi,
      addressLine1,
      addressLine2,
      city,
      state,
      postalCode,
      phone: phoneText && formatPhone(digits),
      timezone,
      isActive: formData.get("isActive") === "yes",
    },
  };
}

function checkTimes(open: unknown, close: unknown): { times: [string, string] } | { error: string } {
  if (typeof open !== "string" || typeof close !== "string" || !LOCAL_TIME.test(open) || !LOCAL_TIME.test(close)) {
    return { error: "Enter both times." };
  }
  // Zero-padded "HH:MM" sorts in time order.
  return open < close ? { times: [open, close] } : { error: "The end time must be after the start time." };
}

/** Seven days, from fields named closed-0, open-0, close-0 and so on. Errors are keyed day-0. */
export function parseHours(formData: FormData): Parsed<HoursDay[]> {
  const errors: ClinicalErrors = {};
  const input = DAYS.map((_, dayOfWeek): HoursDay => {
    if (formData.get(`closed-${dayOfWeek}`) !== null) return { dayOfWeek, isClosed: true, open: "", close: "" };
    const open = formData.get(`open-${dayOfWeek}`);
    const close = formData.get(`close-${dayOfWeek}`);
    const checked = checkTimes(open, close);
    if ("error" in checked) {
      errors[`day-${dayOfWeek}`] = open || close ? checked.error : "Enter both times, or check Closed.";
      return { dayOfWeek, isClosed: true, open: "", close: "" };
    }
    return { dayOfWeek, isClosed: false, open: checked.times[0], close: checked.times[1] };
  });
  return isClean(errors) ? { ok: true, input } : { ok: false, errors };
}

export type ShiftTimes = { start: string; end: string };
export type NewShiftInput = ShiftTimes & { providerId: string; days: number[] };
export type ShiftInput = ShiftTimes & { dayOfWeek: number };

function checkShiftTimes(formData: FormData, errors: ClinicalErrors): ShiftTimes {
  const checked = checkTimes(formData.get("start"), formData.get("end"));
  if ("times" in checked) return { start: checked.times[0], end: checked.times[1] };
  errors.end = checked.error;
  return { start: "", end: "" };
}

export function parseNewShift(formData: FormData): Parsed<NewShiftInput> {
  const errors: ClinicalErrors = {};
  const providerId = asUuid(formData.get("providerId"));
  if (!providerId) errors.providerId = "Choose a provider.";
  const days = DAYS.map((_, day) => day).filter((day) => formData.get(`day-${day}`) !== null);
  if (days.length === 0) errors.days = "Choose at least one day.";
  const times = checkShiftTimes(formData, errors);
  return providerId && isClean(errors) ? { ok: true, input: { providerId, days, ...times } } : { ok: false, errors };
}

export function parseShift(formData: FormData): Parsed<ShiftInput> {
  const errors: ClinicalErrors = {};
  const day = formData.get("dayOfWeek");
  const dayOfWeek = typeof day === "string" && /^[0-6]$/.test(day) ? Number(day) : null;
  if (dayOfWeek === null) errors.dayOfWeek = "Choose a day.";
  const times = checkShiftTimes(formData, errors);
  return dayOfWeek !== null && isClean(errors) ? { ok: true, input: { dayOfWeek, ...times } } : { ok: false, errors };
}

export function parseRoom(formData: FormData): Parsed<{ name: string; roomType: RoomType }> {
  const errors: ClinicalErrors = {};
  const name = line(formData.get("name"));
  if (!name) errors.name = "Room name is required.";
  else if (name.length > 50) errors.name = "Room name must be 50 characters or fewer.";
  const roomType = Object.values(RoomType).find((value) => value === formData.get("roomType"));
  if (!roomType) errors.roomType = "Choose a room type.";
  return name && roomType && isClean(errors) ? { ok: true, input: { name, roomType } } : { ok: false, errors };
}
