import { formatRange, DAYS } from "@/src/lib/location-format";
import type { Option } from "@/src/lib/encounter-format";
import type { WeeklyShift } from "@/src/lib/appointment-format";
import { isScheduleDate } from "@/src/lib/appointment-input";

/** The chosen provider's hours at the chosen location on that weekday, and where else they are. */
export function ProviderHours({
  shifts,
  provider,
  location,
  date,
}: {
  shifts: WeeklyShift[];
  provider?: Option;
  location?: Option;
  date: string;
}) {
  if (!provider || !location || !isScheduleDate(date)) return null;
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  const own = shifts.filter(({ providerId }) => providerId === provider.id);
  const here = own.filter(({ locationId }) => locationId === location.id);
  const today = here.filter(({ dayOfWeek }) => dayOfWeek === day);
  const elsewhere = own.filter(({ locationId, dayOfWeek }) => dayOfWeek === day && locationId !== location.id);
  const otherDays = [...new Set(here.map(({ dayOfWeek }) => dayOfWeek))].sort().map((item) => DAYS[item].slice(0, 3));
  const list = (items: WeeklyShift[]) => items.map(({ start, end }) => formatRange(start, end)).join(", ");

  return (
    <div role="status" className="rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-950">
      <p>
        <span className="font-semibold">{provider.name}</span> at {location.name} on {DAYS[day]}s:{" "}
        <span className="font-semibold">{today.length > 0 ? list(today) : "no hours"}</span>
      </p>
      {elsewhere.map((shift) => (
        <p key={`${shift.locationId}-${shift.start}`} className="mt-0.5">
          Also that day: {shift.location}, {formatRange(shift.start, shift.end)}
        </p>
      ))}
      {today.length === 0 && otherDays.length > 0 && <p className="mt-0.5">Works here on {otherDays.join(", ")}.</p>}
    </div>
  );
}
