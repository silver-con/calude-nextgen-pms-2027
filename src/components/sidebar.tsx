"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NURSE_STATION_PERMISSIONS } from "@/src/lib/task-format";

type NavItem = {
  label: string;
  /** Items without an href are not built yet. */
  href?: string;
  /** Set when opening the page is an audited VIEW, or when preloading it would run many queries. */
  noPrefetch?: boolean;
  /** Hidden from users who lack this permission. Items without one are for all staff. */
  permission?: string;
  /** Hidden from users who have none of these. */
  anyPermission?: readonly string[];
};

const SECTIONS: { title: string; items: NavItem[] }[] = [
  {
    title: "Clinic",
    items: [
      { label: "Dashboard", href: "/", noPrefetch: true },
      { label: "Patients", href: "/patients", permission: "patient.view" },
      { label: "Schedule", href: "/schedule", noPrefetch: true, permission: "schedule.view" },
      { label: "Nurse Station", href: "/nurse", noPrefetch: true, anyPermission: NURSE_STATION_PERMISSIONS },
      { label: "Billing", href: "/billing", permission: "billing.view" },
    ],
  },
  {
    title: "Admin",
    items: [
      { label: "Staff & Permissions", href: "/admin/staff", permission: "users.manage" },
      { label: "Locations", href: "/admin/locations", permission: "users.manage" },
      { label: "Audit Logs", href: "/admin/audit-logs", permission: "audit.view" },
    ],
  },
];

/** Platform admins belong to no clinic, so they get their own short menu. */
const PLATFORM_SECTIONS: typeof SECTIONS = [
  {
    title: "Platform",
    items: [
      { label: "Platform Admin", href: "/platform-admin" },
      { label: "Platform Team", href: "/platform-admin/team" },
      { label: "Audit Logs", href: "/admin/audit-logs", permission: "audit.view" },
    ],
  },
];

export function Sidebar({
  organizationName,
  permissions,
  isPlatformAdmin,
}: {
  organizationName: string;
  permissions: string[];
  isPlatformAdmin: boolean;
}) {
  const pathname = usePathname();
  const sections = (isPlatformAdmin ? PLATFORM_SECTIONS : SECTIONS).map(({ title, items }) => ({
    title,
    items: items.filter(
      ({ permission, anyPermission }) =>
        (!permission || permissions.includes(permission)) &&
        (!anyPermission || anyPermission.some((key) => permissions.includes(key))),
    ),
  })).filter(({ items }) => items.length > 0);

  // Only the closest match, because one item's address can start with another's.
  const activeHref = sections
    .flatMap(({ items }) => items.flatMap(({ href }) => href ?? []))
    .filter((href) => pathname === href || pathname.startsWith(`${href}/`))
    .sort((a, b) => b.length - a.length)[0];

  return (
    <>
      <div className="px-5 py-5">
        <p className="font-semibold text-slate-900">{organizationName}</p>
        <p className="text-xs text-slate-500">NextGen PMS</p>
      </div>
      <nav aria-label="Main" className="space-y-5 px-3 pb-5">
        {sections.map(({ title, items }) => (
          <div key={title}>
            <p className="px-2 pb-1 text-xs font-medium text-slate-500">{title}</p>
            <ul className="space-y-0.5">
              {items.map(({ label, href, noPrefetch }) => {
                const isActive = href !== undefined && href === activeHref;
                return (
                  <li key={label}>
                    {href ? (
                      <Link
                        href={href}
                        prefetch={noPrefetch ? false : undefined}
                        aria-current={isActive ? "page" : undefined}
                        className={`block rounded-md px-2 py-2 text-sm font-medium ${
                          isActive ? "bg-teal-50 text-teal-800" : "text-slate-700 hover:bg-slate-100"
                        }`}
                      >
                        {label}
                      </Link>
                    ) : (
                      <span className="flex items-center justify-between px-2 py-2 text-sm text-slate-500">
                        {label}
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">Soon</span>
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
    </>
  );
}
