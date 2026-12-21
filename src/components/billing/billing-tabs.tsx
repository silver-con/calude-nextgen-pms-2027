import Link from "next/link";

/** Page title with the Claims and Fee Schedule tabs. Fee Schedule needs billing.manage. */
export function BillingTabs({ active, canManage }: { active: "claims" | "fees"; canManage: boolean }) {
  const tabs = [
    { key: "claims", label: "Claims", href: "/billing" },
    ...(canManage ? [{ key: "fees", label: "Fee Schedule", href: "/billing/fee-schedule" }] : []),
  ];
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-xl font-semibold">Billing</h1>
      <nav aria-label="Billing sections" className="inline-flex rounded-md border border-slate-300 bg-white p-0.5">
        {tabs.map(({ key, label, href }) => (
          <Link
            key={key}
            href={href}
            aria-current={active === key ? "page" : undefined}
            className={`rounded px-3 py-1.5 text-sm font-medium ${
              active === key ? "bg-teal-700 text-white" : "text-slate-700 hover:bg-slate-100"
            }`}
          >
            {label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
