import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Notice } from "@/src/components/clinical/ui";
import { NewOperatorForm } from "@/src/components/platform/new-operator-form";
import { getPlatformAdminSession } from "@/src/lib/platform";
import { canManageTeam, listOperatorRoles } from "@/src/lib/platform-team";

export const metadata: Metadata = { title: "Add platform operator | NextGen PMS" };

export default function NewOperatorPage() {
  return (
    <div className="max-w-4xl">
      <Suspense fallback={<p className="text-sm text-slate-500">Loading form…</p>}>
        <NewOperator />
      </Suspense>
    </div>
  );
}

async function NewOperator() {
  const session = await getPlatformAdminSession();
  if (!session) notFound();
  return (
    <>
      <Link href="/platform-admin/team" className="text-sm font-medium text-teal-700 hover:underline">
        ‹ Platform Team
      </Link>
      <h1 className="mt-3 mb-5 text-xl font-semibold">Add platform operator</h1>
      {canManageTeam(session) ? (
        // The key empties the form when the role switcher changes the user.
        <NewOperatorForm key={session.userId} roles={await listOperatorRoles()} />
      ) : (
        <Notice tone="info">Only a Platform Super-Admin can add platform operators.</Notice>
      )}
    </>
  );
}
