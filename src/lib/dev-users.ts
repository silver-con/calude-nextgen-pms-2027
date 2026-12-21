// Development only: the accounts offered by the role switcher. Lists staff of
// every clinic, so it refuses to run without the development sign-in bypass.
import "server-only";
import { isDevAuthBypassEnabled } from "./auth";
import { prisma } from "./prisma";

export type DevUserGroup = { id: string; label: string; users: { email: string; label: string }[] };

/** The platform team first, then each clinic's active staff. */
export async function listDevUserGroups(): Promise<DevUserGroup[]> {
  if (!isDevAuthBypassEnabled()) throw new Error("Listing users is only available in development.");

  const organizations = await prisma.organization.findMany({
    where: { deletedAt: null },
    orderBy: [{ isPlatform: "desc" }, { name: "asc" }, { id: "asc" }],
    select: {
      id: true,
      name: true,
      isActive: true,
      isPlatform: true,
      users: {
        where: { isActive: true, deletedAt: null, role: { deletedAt: null } },
        orderBy: { id: "asc" },
        select: { email: true, firstName: true, lastName: true, role: { select: { name: true } } },
      },
    },
  });
  return organizations
    .filter(({ users }) => users.length > 0)
    .map(({ id, name, isActive, isPlatform, users }) => ({
      id,
      label: isPlatform ? "Platform Team" : isActive ? name : `${name} (Suspended)`,
      users: users.map(({ email, firstName, lastName, role }) => ({
        email,
        label: `${firstName} ${lastName} - ${role.name}`,
      })),
    }));
}
