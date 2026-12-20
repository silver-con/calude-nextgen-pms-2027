import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { NoAccess } from "@/src/components/no-access";
import { PatientForm } from "@/src/components/patient-form";
import { fullName } from "@/src/lib/patient-format";
import { EDIT_PATIENTS, getPatientAccess, getPatientForEdit, listProviders } from "@/src/lib/patients";

export const metadata: Metadata = { title: "Edit patient | NextGen PMS" };

export default function EditPatientPage({ params }: PageProps<"/patients/[patientId]/edit">) {
  return (
    <div className="max-w-5xl">
      <Suspense fallback={<p className="text-sm text-slate-500">Loading patient…</p>}>
        <EditPatient params={params} />
      </Suspense>
    </div>
  );
}

async function EditPatient({ params }: Pick<PageProps<"/patients/[patientId]/edit">, "params">) {
  const { patientId } = await params;
  const access = await getPatientAccess(EDIT_PATIENTS);
  if (!access) return <NoAccess permission={EDIT_PATIENTS} />;

  const found = await getPatientForEdit(access.session, patientId);
  if (!found) notFound();
  const { patient, values } = found;
  const providers = await listProviders(access.session.organizationId, patient.primaryProviderId);
  const chartHref = `/patients/${patient.id}`;

  return (
    <>
      <Link href={chartHref} prefetch={false} className="text-sm font-medium text-teal-700 hover:underline">
        ‹ Back to chart
      </Link>
      <h1 className="mt-3 text-xl font-semibold">Edit {fullName(patient)}</h1>
      <p className="mt-1 mb-5 text-sm text-slate-600">
        {patient.mrn} · Every change is recorded in the audit log with its before and after values.
      </p>
      <PatientForm
        patientId={patient.id}
        initialValues={values}
        providers={providers}
        hasSsn={patient.hasSsn}
        cancelHref={chartHref}
      />
    </>
  );
}
