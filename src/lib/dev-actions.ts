"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { DEV_USER_COOKIE, getSessionState, isDevAuthBypassEnabled } from "./auth";
import { CLINIC_ADMIN_ROLE } from "./clinic-defaults";
import { requirePlatformAdmin } from "./platform";
import { prisma } from "./prisma";

function requireDevelopment() {
  if (!isDevAuthBypassEnabled()) throw new Error("Switching users is only available in development.");
}

async function signInAs(email: string) {
  (await cookies()).set(DEV_USER_COOKIE, email, { httpOnly: true, sameSite: "lax", path: "/" });
  // Re-render everything, including pages prefetched as the previous user.
  revalidatePath("/", "layout");
}

/**
 * Development only: act as any active user of any clinic, suspended ones
 * included. Returns the page to load when the organization changes, because the
 * current page may show a record of the previous one. Otherwise null.
 */
export async function switchDevUser(email: string): Promise<string | null> {
  requireDevelopment();
  if (typeof email !== "string") throw new Error("Invalid email.");

  const user = await prisma.user.findFirst({
    where: { email, isActive: true, deletedAt: null, organization: { deletedAt: null } },
    select: { email: true, isPlatformAdmin: true, organizationId: true },
  });
  if (!user) throw new Error("No active user has that email.");

  const state = await getSessionState();
  await signInAs(user.email);
  if (state.status === "active" && state.session.organizationId === user.organizationId) return null;
  return user.isPlatformAdmin ? "/platform-admin" : "/";
}

/** Development only: a platform admin signs in as the clinic's first active Clinic Admin. */
export async function switchToClinic(organizationId: string): Promise<{ ok: true; href: string } | { ok: false; error: string }> {
  requireDevelopment();
  await requirePlatformAdmin();
  if (typeof organizationId !== "string") throw new Error("Invalid organization.");

  const user = await prisma.user.findFirst({
    where: {
      organizationId,
      isActive: true,
      deletedAt: null,
      role: { name: CLINIC_ADMIN_ROLE, deletedAt: null },
      organization: { isPlatform: false, deletedAt: null },
    },
    orderBy: { id: "asc" },
    select: { email: true },
  });
  if (!user) return { ok: false, error: "This clinic has no active Clinic Admin." };
  await signInAs(user.email);
  return { ok: true, href: "/" };
}
