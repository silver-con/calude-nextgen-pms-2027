import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { CurrentDevRoleBanner } from "@/src/components/current-dev-role-banner";
import { FreshPage } from "@/src/components/platform/fresh-page";
import { getSessionState } from "@/src/lib/auth";

export const metadata: Metadata = { title: "Clinic suspended | NextGen PMS" };

/** Where staff of a suspended clinic land. Outside the app shell, so it shows no clinic pages or data. */
export default function SuspendedPage() {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      <CurrentDevRoleBanner />
      <main className="flex flex-1 items-center justify-center px-4 py-10">
        <Suspense fallback={null}>
          <Suspended />
        </Suspense>
      </main>
    </div>
  );
}

async function Suspended() {
  const state = await getSessionState();
  // Reloading this page after the clinic is activated again goes back to the app.
  if (state.status !== "suspended") redirect("/");
  return (
    <div className="max-w-md rounded-lg border border-red-200 bg-white p-6">
      <FreshPage />
      <h1 className="text-lg font-semibold">Clinic suspended</h1>
      <p className="mt-2 text-sm text-slate-700">
        {state.organizationName} is suspended, so its staff can&apos;t use NextGen PMS right now. Your clinic&apos;s data
        has not been deleted.
      </p>
      <p className="mt-2 text-sm text-slate-700">Contact NextGen PMS support to have the clinic activated again.</p>
    </div>
  );
}
