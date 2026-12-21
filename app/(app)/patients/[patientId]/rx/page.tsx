import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { NoAccess } from "@/src/components/no-access";
import { PatientChartHeader } from "@/src/components/patient-banner";
import { RxWorkspace } from "@/src/components/rx/rx-workspace";
import { EDIT_NOTES, VIEW_NOTES } from "@/src/lib/encounters";
import { todayIn } from "@/src/lib/patient-format";
import {
  EDIT_PATIENTS,
  getOrganizationTimezone,
  getPatientAccess,
  getPatientChart,
  VIEW_PATIENTS,
} from "@/src/lib/patients";
import { getRxAccess, listPrescriptions, loadRxFormOptions, loadRxSafety } from "@/src/lib/prescriptions";

export const metadata: Metadata = { title: "Medications & Rx | NextGen PMS" };

export default function RxPage({ params }: PageProps<"/patients/[patientId]/rx">) {
  return (
    <div className="max-w-6xl">
      <Link href="/patients" className="text-sm font-medium text-teal-700 hover:underline">
        ‹ Patients
      </Link>
      <Suspense fallback={<p className="mt-4 text-sm text-slate-500">Loading prescriptions…</p>}>
        <Prescriptions params={params} />
      </Suspense>
    </div>
  );
}

async function Prescriptions({ params }: Pick<PageProps<"/patients/[patientId]/rx">, "params">) {
  const { patientId } = await params;
  const access = await getPatientAccess(VIEW_PATIENTS);
  const rx = access && getRxAccess(access.permissions);
  if (!access || !rx?.canView) {
    return (
      <div className="mt-4">
        <NoAccess permission={access ? VIEW_NOTES : VIEW_PATIENTS} />
      </div>
    );
  }

  // Records the HIPAA VIEW entry: this page shows every prescription.
  const { session } = access;
  const patient = await getPatientChart(session, patientId, "PatientPrescriptions");
  if (!patient) notFound();
  const [prescriptions, safety, timeZone, options] = await Promise.all([
    listPrescriptions(session.organizationId, patient.id, rx.canEdit),
    loadRxSafety(session.organizationId, patient.id),
    getOrganizationTimezone(session.organizationId),
    rx.canEdit ? loadRxFormOptions(session, patient.id, patient) : null,
  ]);

  return (
    <>
      <PatientChartHeader
        patient={patient}
        today={todayIn(timeZone)}
        canEdit={access.permissions.has(EDIT_PATIENTS)}
        activeTab="rx"
      />
      {!rx.canEdit && (
        <p className="mt-4 rounded-md border border-slate-200 bg-white px-4 py-2 text-xs text-slate-600">
          <span className="font-semibold text-slate-800">View only.</span> Writing prescriptions needs the{" "}
          <code className="rounded bg-slate-100 px-1">{EDIT_NOTES}</code> permission.
        </p>
      )}
      <RxWorkspace
        key={`${session.userId}-${patient.id}`}
        patientId={patient.id}
        userId={session.userId}
        initial={prescriptions}
        initialSafety={safety}
        canEdit={rx.canEdit}
        canSign={rx.canSign}
        options={options}
        timeZone={timeZone}
      />
    </>
  );
}
