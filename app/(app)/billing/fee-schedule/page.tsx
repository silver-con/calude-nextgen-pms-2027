import type { Metadata } from "next";
import { Suspense } from "react";
import { BillingTabs } from "@/src/components/billing/billing-tabs";
import { FeeScheduleTable } from "@/src/components/billing/fee-schedule-table";
import { NoAccess } from "@/src/components/no-access";
import { getBillingAccess, MANAGE_BILLING } from "@/src/lib/billing";
import { listFees } from "@/src/lib/fee-schedule";
import { getPatientAccess } from "@/src/lib/patients";

export const metadata: Metadata = { title: "Fee Schedule | NextGen PMS" };

export default function FeeSchedulePage() {
  return (
    <div className="max-w-5xl">
      <Suspense fallback={<h1 className="text-xl font-semibold">Billing</h1>}>
        <FeeSchedule />
      </Suspense>
    </div>
  );
}

async function FeeSchedule() {
  const allowed = await getPatientAccess(MANAGE_BILLING);
  if (!allowed || !getBillingAccess(allowed.permissions).canManage) {
    return (
      <>
        <h1 className="mb-4 text-xl font-semibold">Fee Schedule</h1>
        <NoAccess permission={MANAGE_BILLING} />
      </>
    );
  }
  const fees = await listFees(allowed.session.organizationId);
  return (
    <>
      <BillingTabs active="fees" canManage />
      {/* Fresh data on every load; Next.js otherwise keeps the old list in the browser. */}
      <FeeScheduleTable key={`${allowed.session.userId}:${fees.map(({ updatedAt }) => updatedAt).join()}`} initial={fees} />
    </>
  );
}
