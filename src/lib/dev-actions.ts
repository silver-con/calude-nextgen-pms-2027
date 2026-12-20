"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { DEV_USER_COOKIE, getCurrentSession, isDevAuthBypassEnabled } from "./auth";
import { prisma } from "./prisma";

/** Development only: act as another active staff member of the same organization. */
export async function switchDevUser(email: string) {
  if (!isDevAuthBypassEnabled()) throw new Error("Switching users is only available in development.");
  if (typeof email !== "string") throw new Error("Invalid email.");

  const session = await getCurrentSession();
  if (!session) throw new Error("No current session.");

  const user = await prisma.user.findFirst({
    where: { email, organizationId: session.organizationId, isActive: true, deletedAt: null },
    select: { email: true },
  });
  if (!user) throw new Error("No active staff member has that email.");

  (await cookies()).set(DEV_USER_COOKIE, user.email, { httpOnly: true, sameSite: "lax", path: "/" });
  // Re-render everything, including pages prefetched as the previous user.
  revalidatePath("/", "layout");
}
