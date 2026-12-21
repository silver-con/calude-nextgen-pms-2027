"use server";

import { revalidatePath } from "next/cache";
import { ForbiddenError, getCurrentSession } from "@/src/lib/auth";
import { ClinicalInputError } from "@/src/lib/clinical";
import { setStaffLocations, type StaffLocationsInput } from "@/src/lib/location-access";
import { setStaffPermission, StaffPermissionError } from "@/src/lib/staff";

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
