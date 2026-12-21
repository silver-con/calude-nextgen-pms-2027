import type { Metadata } from "next";
import { Suspense } from "react";
import { BillingTabs } from "@/src/components/billing/billing-tabs";
import { ClaimFilters } from "@/src/components/billing/claim-filters";
import { ClaimsTable } from "@/src/components/billing/claims-table";
import { KpiStrip } from "@/src/components/billing/kpi-strip";
import { ReadyToBill } from "@/src/components/billing/ready-to-bill";
import { RefreshOnReturn } from "@/src/components/billing/refresh-on-return";
import { NoAccess } from "@/src/components/no-access";
import { getBillingAccess, listClaims, listReadyVisits, loadBillingTotals, VIEW_BILLING } from "@/src/lib/billing";
import { formatCents } from "@/src/lib/billing-format";
import { parseClaimsQuery } from "@/src/lib/billing-input";
import { getPatientAccess } from "@/src/lib/patients";

export const metadata: Metadata = { title: "Billing | NextGen PMS" };

export default function BillingPage({ searchParams }: PageProps<"/billing">) {
  return (
    <div className="max-w-6xl">
      <Suspense fallback={<h1 className="text-xl font-semibold">Billing</h1>}>
        <BillingDashboard searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function BillingDashboard({ searchParams }: Pick<PageProps<"/billing">, "searchParams">) {
  const allowed = await getPatientAccess(VIEW_BILLING);
  if (!allowed) {
    return (
      <>
        <h1 className="mb-4 text-xl font-semibold">Billing</h1>
        <NoAccess permission={VIEW_BILLING} />
      </>
    );
  }

  const { organizationId } = allowed.session;
  const access = getBillingAccess(allowed.permissions);
  const query = parseClaimsQuery(await searchParams);
  const [totals, ready, claims] = await Promise.all([
    loadBillingTotals(organizationId),
    listReadyVisits(organizationId),
    listClaims(organizationId, query),
  ]);

  return (
    <>
      <RefreshOnReturn />
      <BillingTabs active="claims" canManage={access.canManage} />
      <KpiStrip
        label="Clinic totals"
        tiles={[
          { label: "Total Charges", cents: totals.totalChargeCents },
          { label: "Insurance Paid", cents: totals.insurancePaidCents },
          {
            label: "Adjustments",
            cents: totals.adjustmentCents,
            detail: `Contractual ${formatCents(totals.contractualCents)} · Write-offs ${formatCents(totals.writeOffCents)}`,
          },
          { label: "Patient Paid", cents: totals.patientPaidCents },
          {
            label: "Outstanding Balance Due",
            cents: totals.balanceDueCents,
            detail: totals.creditCents > 0 ? `After ${formatCents(totals.creditCents)} in credits` : undefined,
            strong: true,
          },
        ]}
      />
      <p className="mt-1.5 text-xs text-slate-500">All dates, every claim except void ones.</p>
      <ReadyToBill visits={ready.visits} total={ready.total} access={access} />
      <h2 className="mb-3 font-semibold text-slate-900">Claims</h2>
      <ClaimFilters q={query.q} status={query.status} />
      <ClaimsTable {...claims} query={query} />
    </>
  );
}
