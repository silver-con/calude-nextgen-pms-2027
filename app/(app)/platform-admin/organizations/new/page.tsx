import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { NewClinicForm } from "@/src/components/platform/new-clinic-form";
import { getPlatformAdminSession } from "@/src/lib/platform";

export const metadata: Metadata = { title: "New clinic | NextGen PMS" };

export default function NewClinicPage() {
  return (
    <div className="max-w-4xl">
      <Suspense fallback={<p className="text-sm text-slate-500">Loading…</p>}>
        <NewClinic />
      </Suspense>
    </div>
  );
}

async function NewClinic() {
  if (!(await getPlatformAdminSession())) notFound();
  return (
    <>
      <Link href="/platform-admin" className="text-sm font-medium text-teal-700 hover:underline">
        ‹ Platform Admin
      </Link>
      <h1 className="mt-3 mb-5 text-xl font-semibold">New clinic</h1>
      <NewClinicForm />
    </>
  );
}
