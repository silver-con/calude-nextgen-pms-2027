"use server";

import { revalidatePath } from "next/cache";
import { ForbiddenError, getCurrentSession, type Session } from "@/src/lib/auth";
import { ClinicalInputError } from "@/src/lib/clinical";
import type { ActionResult, ClinicalErrors } from "@/src/lib/clinical-format";
import { setStaffLocations, type StaffLocationsInput } from "@/src/lib/location-access";
import { getStaffAdminSession, setStaffPermission, StaffPermissionError } from "@/src/lib/staff";
import { type LocationChoice, parseNewStaff, parseStaffDetails } from "@/src/lib/staff-input";
import { createStaff, StaffInputError, type StaffSaveResult, updateStaff } from "@/src/lib/staff-members";

export type SavePermissionResult = { ok: true } | { ok: false; error: string };

export async function savePermission(input: {
  userId: string;
  permissionId: string;
  allowed: boolean;
}): Promise<SavePermissionResult> {
  const session = await getCurrentSession();
  if (!session) return { ok: false, error: "You are not signed in." };

  try {
    await setStaffPermission(session, input);
  } catch (error) {
    if (error instanceof StaffPermissionError) return { ok: false, error: error.message };
    if (error instanceof ForbiddenError) {
      return { ok: false, error: "You don't have permission to manage staff." };
    }
    console.error("Saving a staff permission failed:", error);
    return { ok: false, error: "Couldn't save this change. Please try again." };
  }

  revalidatePath("/", "layout");
  return { ok: true };
}

export async function saveLocationAccess(input: StaffLocationsInput): Promise<SavePermissionResult> {
  const session = await getCurrentSession();
  if (!session) return { ok: false, error: "You are not signed in." };

  try {
    await setStaffLocations(session, input);
  } catch (error) {
    if (error instanceof ClinicalInputError) return { ok: false, error: error.message };
    if (error instanceof ForbiddenError) {
      return { ok: false, error: "You don't have permission to manage staff." };
    }
    console.error("Saving location access failed:", error);
    return { ok: false, error: "Couldn't save this change. Please try again." };
  }

  revalidatePath("/", "layout");
  return { ok: true };
}

const invalid = (errors: ClinicalErrors) =>
  ({ ok: false, errors: { form: "Please fix the highlighted fields.", ...errors } }) as const;

async function withStaffAdmin<T>(run: (session: Session) => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  const denied = invalid({ form: "You don't have permission to manage staff." });
  const session = await getStaffAdminSession();
  if (!session) return denied;
  try {
    return await run(session);
  } catch (error) {
    if (error instanceof StaffInputError) return invalid(error.errors);
    if (error instanceof ForbiddenError) return denied;
    console.error("Saving a staff member failed:", error);
    return invalid({ form: "Couldn't save the change. Please try again." });
  }
}

/** Returns the new staff member's id. */
export async function createStaffAction(formData: FormData, locations: LocationChoice): Promise<ActionResult<string>> {
  return withStaffAdmin(async (session) => {
    const parsed = parseNewStaff(formData, locations);
    if (!parsed.ok) return invalid(parsed.errors);
    const id = await createStaff(session, parsed.input);
    // The layout too, so the development role switcher lists them.
    revalidatePath("/", "layout");
    return { ok: true, data: id };
  });
}

/** `confirmed` is the impact the admin agreed to, as returned by the first call. */
export async function updateStaffAction(
  userId: string,
  expectedUpdatedAt: string,
  confirmed: string | null,
  formData: FormData,
): Promise<ActionResult<StaffSaveResult>> {
  return withStaffAdmin(async (session) => {
    const parsed = parseStaffDetails(formData);
    if (!parsed.ok) return invalid(parsed.errors);
    const result = await updateStaff(session, userId, expectedUpdatedAt, parsed.input, confirmed);
    if (result.saved) revalidatePath("/", "layout");
    return { ok: true, data: result };
  });
}
