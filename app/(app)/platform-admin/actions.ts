"use server";

// Platform admin saves. The platform admin flag is checked here and again
// inside each transaction.
import { revalidatePath } from "next/cache";
import { ForbiddenError, type Session } from "@/src/lib/auth";
import type { ActionResult, ClinicalErrors } from "@/src/lib/clinical-format";
import { createClinic, getPlatformAdminSession, PlatformInputError, setClinicActive } from "@/src/lib/platform";
import { parseNewClinic } from "@/src/lib/platform-input";

const NOT_ADMIN = "Only a platform admin can do this.";

const failed = (form: string) => ({ ok: false, errors: { form } }) as const;
const invalid = (errors: ClinicalErrors) =>
  ({ ok: false, errors: { form: "Please fix the highlighted fields.", ...errors } }) as const;

async function withPlatformAdmin<T>(run: (session: Session) => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  const session = await getPlatformAdminSession();
  if (!session) return failed(NOT_ADMIN);
  try {
    const result = await run(session);
    if (result.ok) revalidatePath("/", "layout");
    return result;
  } catch (error) {
    if (error instanceof PlatformInputError) return invalid(error.errors);
    if (error instanceof ForbiddenError) return failed(NOT_ADMIN);
    console.error("Platform action failed:", error);
    return failed("Couldn't save the change. Please try again.");
  }
}

/** Returns the new clinic's id. */
export async function createClinicAction(formData: FormData): Promise<ActionResult<string>> {
  return withPlatformAdmin(async (session) => {
    const parsed = parseNewClinic(formData);
    if (!parsed.ok) return invalid(parsed.errors);
    return { ok: true, data: await createClinic(session, parsed.input) };
  });
}

export async function setClinicActiveAction(clinicId: string, isActive: boolean): Promise<ActionResult<null>> {
  return withPlatformAdmin(async (session) => {
    await setClinicActive(session, clinicId, isActive);
    return { ok: true, data: null };
  });
}
