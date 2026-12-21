"use server";

// Platform team saves. The role is checked inside each transaction.
import { revalidatePath } from "next/cache";
import { ForbiddenError, type Session } from "@/src/lib/auth";
import type { ActionResult, ClinicalErrors } from "@/src/lib/clinical-format";
import { getPlatformAdminSession, PlatformInputError } from "@/src/lib/platform";
import { parseNewOperator, parseOperatorDetails } from "@/src/lib/platform-input";
import { createOperator, updateOperator } from "@/src/lib/platform-team";

const invalid = (errors: ClinicalErrors) =>
  ({ ok: false, errors: { form: "Please fix the highlighted fields.", ...errors } }) as const;

async function withPlatformAdmin<T>(run: (session: Session) => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  const denied = invalid({ form: "Only a Platform Super-Admin can change the platform team." });
  const session = await getPlatformAdminSession();
  if (!session) return denied;
  try {
    const result = await run(session);
    // The layout too, so the development role switcher is up to date.
    if (result.ok) revalidatePath("/", "layout");
    return result;
  } catch (error) {
    if (error instanceof PlatformInputError) return invalid(error.errors);
    if (error instanceof ForbiddenError) return denied;
    console.error("Saving a platform operator failed:", error);
    return invalid({ form: "Couldn't save the change. Please try again." });
  }
}

/** Returns the new operator's id. */
export async function createOperatorAction(formData: FormData): Promise<ActionResult<string>> {
  return withPlatformAdmin(async (session) => {
    const parsed = parseNewOperator(formData);
    if (!parsed.ok) return invalid(parsed.errors);
    return { ok: true, data: await createOperator(session, parsed.input) };
  });
}

export async function updateOperatorAction(
  userId: string,
  expectedUpdatedAt: string,
  formData: FormData,
): Promise<ActionResult<null>> {
  return withPlatformAdmin(async (session) => {
    const parsed = parseOperatorDetails(formData);
    if (!parsed.ok) return invalid(parsed.errors);
    await updateOperator(session, userId, expectedUpdatedAt, parsed.input);
    return { ok: true, data: null };
  });
}
