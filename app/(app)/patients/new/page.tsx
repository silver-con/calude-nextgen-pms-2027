import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { NoAccess } from "@/src/components/no-access";
import { PatientForm } from "@/src/components/patient-form";
import { EDIT_PATIENTS, getPatientAccess, listProviders } from "@/src/lib/patients";

export const metadata: Metadata = { title: "New patient | NextGen PMS" };

export default function NewPatientPage() {
  return (
    <div className="max-w-5xl">
      <Link href="/patients" className="text-sm font-medium text-teal-700 hover:underline">
        ‹ Patients
      </Link>
      <h1 className="mt-3 text-xl font-semibold">New patient</h1>
      <p className="mt-1 mb-5 text-sm text-slate-600">
        Fields marked <span className="text-red-600">*</span> are required. The MRN is assigned when you save.
      </p>
      <Suspense fallback={<p className="text-sm text-slate-500">Loading form…</p>}>
        <NewPatient />
      </Suspense>
    </div>
  );
}

async function NewPatient() {
  const access = await getPatientAccess(EDIT_PATIENTS);
  if (!access) return <NoAccess permission={EDIT_PATIENTS} />;

  const providers = await listProviders(access.session.organizationId);
  return (
    <PatientForm
      patientId={null}
      initialValues={{ administrativeSex: "", preferredLanguage: "en" }}
      providers={providers}
      cancelHref="/patients"
    />
  );
}
