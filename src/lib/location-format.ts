// Labels and plain data shapes for locations, operating hours and provider
// shifts. Safe to import from client components: no database access here.
import type { LocationType, RoomType } from "@/app/generated/prisma/enums";
import { formatLocalTime } from "./appointment-format";

export const LOCATION_TYPE_LABELS: Record<LocationType, string> = { PHYSICAL: "Physical", TELEHEALTH: "Telehealth" };

export const ROOM_TYPE_LABELS: Record<RoomType, string> = { EXAM: "Exam", PROCEDURE: "Procedure", TRIAGE: "Triage" };

export type RoomItem = { id: string; name: string; roomType: RoomType; isActive: boolean; updatedAt: string };

/** 0 = Sunday ... 6 = Saturday, as stored. */
export const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export const TIME_ZONES: Record<string, string> = {
  "America/New_York": "Eastern",
  "America/Chicago": "Central",
  "America/Denver": "Mountain",
  "America/Phoenix": "Arizona",
  "America/Los_Angeles": "Pacific",
  "America/Anchorage": "Alaska",
  "Pacific/Honolulu": "Hawaii",
  "America/Puerto_Rico": "Puerto Rico and US Virgin Islands",
  "Pacific/Guam": "Guam",
  "Pacific/Pago_Pago": "American Samoa",
};

export const timeZoneLabel = (timeZone: string) => TIME_ZONES[timeZone] ?? timeZone;

export type HoursDay = { dayOfWeek: number; isClosed: boolean; open: string; close: string };

/** Suggested for a new location: Monday to Friday, 8 to 6. */
export const DEFAULT_HOURS: HoursDay[] = DAYS.map((_, dayOfWeek) =>
  dayOfWeek >= 1 && dayOfWeek <= 5
    ? { dayOfWeek, isClosed: false, open: "08:00", close: "18:00" }
    : { dayOfWeek, isClosed: true, open: "", close: "" },
);

export type LocationFields = {
  name: string;
  type: LocationType;
  npi: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  phone: string | null;
  /** Null uses the organization's time zone. */
  timezone: string | null;
  isActive: boolean;
};

export type LocationRow = LocationFields & { id: string; timeZone: string };

export type ShiftItem = {
  id: string;
  providerId: string;
  provider: string;
  dayOfWeek: number;
  start: string;
  end: string;
  updatedAt: string;
};

export type LocationDetail = LocationRow & {
  updatedAt: string;
  /** Always seven days. A day never set up has blank times. */
  hours: HoursDay[];
  /** Changes whenever any day's hours change. */
  hoursVersion: string;
  shifts: ShiftItem[];
};

export const formatRange = (start: string, end: string) => `${formatLocalTime(start)} – ${formatLocalTime(end)}`;

export function formatAddress({ addressLine1, addressLine2, city, state, postalCode }: LocationFields): string {
  const region = [state, postalCode].filter(Boolean).join(" ");
  return [addressLine1, addressLine2, city, region].filter(Boolean).join(", ");
}
