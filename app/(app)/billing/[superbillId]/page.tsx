import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ClaimWorkspace } from "@/src/components/billing/claim-workspace";
import { NoAccess } from "@/src/components/no-access";
import { getBillingAccess, openClaim, VIEW_BILLING } from "@/src/lib/billing";
import { todayIn } from "@/src/lib/patient-format";
import { getOrganizationTimezone, getPatientAccess } from "@/src/lib/patients";

export const metadata: Metadata = { title: "Claim | NextGen PMS" };

type Props = PageProps<"/billing/[superbillId]">;

export default function ClaimPage({ params }: Props) {
  return (
    <div className="max-w-6xl">
      <Suspense fallback={<p className="mt-4 text-sm text-slate-500">Loading claim…</p>}>
        <Claim params={params} />
      </Suspense>
    </div>
  );
}

async function Claim({ params }: Pick<Props, "params">) {
  const { superbillId } = await params;
  const allowed = await getPatientAccess(VIEW_BILLING);
  if (!allowed) return <NoAccess permission={VIEW_BILLING} />;

  const { session, permissions } = allowed;
  // Records the HIPAA VIEW entry for this claim.
  const claim = await openClaim(session, superbillId);
  // Not notFound(): its 404 would stay on screen after the dev role switcher changes user.
  if (!claim) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-6">
        <h1 className="font-semibold text-slate-900">Claim not found</h1>
        <p className="mt-1 text-sm text-slate-600">It doesn&rsquo;t exist, or you don&rsquo;t have access to it.</p>
        <Link href="/billing" className="mt-4 inline-block text-sm font-medium text-teal-700 hover:underline">
          ‹ Claims
        </Link>
      </div>
    );
  }

  return (
    <>
      <Link href="/billing" className="text-sm font-medium text-teal-700 hover:underline">
        ‹ Claims
      </Link>
      {/* A new version or another user starts fresh; Next.js otherwise keeps the old editor state. */}
      <ClaimWorkspace
        key={`${session.userId}:${claim.id}:${claim.updatedAt}`}
        initial={claim}
        access={getBillingAccess(permissions)}
        today={todayIn(await getOrganizationTimezone(session.organizationId))}
      />
    </>
  );
}
