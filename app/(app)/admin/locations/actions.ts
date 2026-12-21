"use server";

// Location saves. Permissions are checked here and again inside each
// transaction. A successful save re-renders the page with fresh data.
import { revalidatePath } from "next/cache";
import { ForbiddenError } from "@/src/lib/auth";
import type { Session } from "@/src/lib/auth";
import type { ActionResult, ClinicalErrors } from "@/src/lib/clinical-format";
import { parseHours, parseLocation, parseNewShift, parseRoom, parseShift } from "@/src/lib/location-input";
import {
  addShifts,
  createLocation,
  LocationInputError,
  saveHours,
  updateLocation,
  updateShift,
} from "@/src/lib/locations";
import { addRoom, setRoomActive } from "@/src/lib/rooms";
import { getStaffAdminSession } from "@/src/lib/staff";

const NO_MANAGE = "You don't have permission to manage locations.";

const invalid = (errors: ClinicalErrors) =>
  ({ ok: false, errors: { form: "Please fix the highlighted fields.", ...errors } }) as const;

async function withAdmin<T>(run: (session: Session) => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  const session = await getStaffAdminSession();
  if (!session) return invalid({ form: NO_MANAGE });
  try {
    const result = await run(session);
    if (result.ok) revalidatePath("/", "layout");
    return result;
  } catch (error) {
    if (error instanceof LocationInputError) return invalid(error.errors);
    if (error instanceof ForbiddenError) return invalid({ form: NO_MANAGE });
    console.error("Location action failed:", error);
    return invalid({ form: "Couldn't save the change. Please try again." });
  }
}

/** Returns the new location's id. */
export async function createLocationAction(formData: FormData): Promise<ActionResult<string>> {
  return withAdmin(async (session) => {
    const fields = parseLocation(formData);
    const hours = parseHours(formData);
    if (!fields.ok || !hours.ok) {
      return invalid({ ...(fields.ok ? {} : fields.errors), ...(hours.ok ? {} : hours.errors) });
    }
    return { ok: true, data: await createLocation(session, fields.input, hours.input) };
  });
}

export async function updateLocationAction(
  id: string,
  expectedUpdatedAt: string,
  formData: FormData,
): Promise<ActionResult<null>> {
  return withAdmin(async (session) => {
    const parsed = parseLocation(formData);
    if (!parsed.ok) return invalid(parsed.errors);
    await updateLocation(session, id, expectedUpdatedAt, parsed.input);
    return { ok: true, data: null, notice: "Location details saved." };
  });
}

export async function saveHoursAction(
  id: string,
  expectedVersion: string,
  formData: FormData,
): Promise<ActionResult<null>> {
  return withAdmin(async (session) => {
    const parsed = parseHours(formData);
    if (!parsed.ok) return invalid(parsed.errors);
    await saveHours(session, id, expectedVersion, parsed.input);
    return { ok: true, data: null, notice: "Operating hours saved." };
  });
}

export async function addShiftAction(locationId: string, formData: FormData): Promise<ActionResult<null>> {
  return withAdmin(async (session) => {
    const parsed = parseNewShift(formData);
    if (!parsed.ok) return invalid(parsed.errors);
    await addShifts(session, locationId, parsed.input);
    return { ok: true, data: null, notice: "Provider shift added." };
  });
}

export async function updateShiftAction(
  locationId: string,
  shiftId: string,
  expectedUpdatedAt: string,
  formData: FormData,
): Promise<ActionResult<null>> {
  return withAdmin(async (session) => {
    const parsed = parseShift(formData);
    if (!parsed.ok) return invalid(parsed.errors);
    await updateShift(session, locationId, shiftId, expectedUpdatedAt, parsed.input);
    return { ok: true, data: null, notice: "Provider shift saved." };
  });
}

export async function removeShiftAction(
  locationId: string,
  shiftId: string,
  expectedUpdatedAt: string,
): Promise<ActionResult<null>> {
  return withAdmin(async (session) => {
    await updateShift(session, locationId, shiftId, expectedUpdatedAt, null);
    return { ok: true, data: null, notice: "Provider shift removed." };
  });
}

export async function addRoomAction(locationId: string, formData: FormData): Promise<ActionResult<null>> {
  return withAdmin(async (session) => {
    const parsed = parseRoom(formData);
    if (!parsed.ok) return invalid(parsed.errors);
    await addRoom(session, locationId, parsed.input);
    return { ok: true, data: null, notice: `${parsed.input.name} added.` };
  });
}

export async function setRoomActiveAction(
  locationId: string,
  roomId: string,
  expectedUpdatedAt: string,
  isActive: boolean,
): Promise<ActionResult<null>> {
  return withAdmin(async (session) => {
    if (typeof isActive !== "boolean") return invalid({ form: "Unknown room status." });
    await setRoomActive(session, locationId, roomId, expectedUpdatedAt, isActive);
    return { ok: true, data: null, notice: isActive ? "Room activated." : "Room deactivated." };
  });
}
