import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { OperatorDetailsCard } from "@/src/components/platform/operator-details-card";
import { getPlatformAdminSession } from "@/src/lib/platform";
import { canManageTeam, getOperator, listOperatorRoles } from "@/src/lib/platform-team";

export const metadata: Metadata = { title: "Platform operator | NextGen PMS" };

export default function OperatorPage({ params }: PageProps<"/platform-admin/team/[userId]">) {
  return (
    <div className="max-w-4xl">
      <Suspense fallback={<p className="text-sm text-slate-500">Loading operator…</p>}>
        <Operator params={params} />
      </Suspense>
    </div>
  );
}

async function Operator({ params }: Pick<PageProps<"/platform-admin/team/[userId]">, "params">) {
  const { userId } = await params;
  const session = await getPlatformAdminSession();
  if (!session) notFound();
  const [operator, roles] = await Promise.all([getOperator(userId), listOperatorRoles()]);
  if (!operator) notFound();

  return (
    <>
      <Link href="/platform-admin/team" className="text-sm font-medium text-teal-700 hover:underline">
        ‹ Platform Team
      </Link>
      <h1 className="mt-3 text-xl font-semibold">
        {operator.firstName} {operator.lastName}
      </h1>
      <p className="mt-1 mb-5 text-sm text-slate-600">
        {operator.roleName} · {operator.isActive ? "Active" : "Deactivated"}
      </p>
      {/* The key starts over when the role switcher changes the user. */}
      <OperatorDetailsCard
        key={`${operator.id}-${session.userId}`}
        operator={operator}
        roles={roles}
        canEdit={canManageTeam(session)}
      />
    </>
  );
}
