import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { LabsWorkspace } from "@/src/components/labs/labs-workspace";
import { NoAccess } from "@/src/components/no-access";
import { PatientChartHeader } from "@/src/components/patient-banner";
import { EDIT_NOTES, VIEW_NOTES } from "@/src/lib/encounters";
import { getLabAccess, listLabOrders, loadOrderFormOptions } from "@/src/lib/labs";
import { todayIn } from "@/src/lib/patient-format";
import {
  EDIT_PATIENTS,
  getOrganizationTimezone,
  getPatientAccess,
  getPatientChart,
  VIEW_PATIENTS,
} from "@/src/lib/patients";

export const metadata: Metadata = { title: "Labs & orders | NextGen PMS" };

export default function LabsPage({ params }: PageProps<"/patients/[patientId]/labs">) {
  return (
    <div className="max-w-6xl">
      <Link href="/patients" className="text-sm font-medium text-teal-700 hover:underline">
        ‹ Patients
      </Link>
      <Suspense fallback={<p className="mt-4 text-sm text-slate-500">Loading lab orders…</p>}>
        <Labs params={params} />
      </Suspense>
    </div>
  );
}

async function Labs({ params }: Pick<PageProps<"/patients/[patientId]/labs">, "params">) {
  const { patientId } = await params;
  const access = await getPatientAccess(VIEW_PATIENTS);
  const labs = access && getLabAccess(access.permissions);
  if (!access || !labs?.canView) {
    return (
      <div className="mt-4">
        <NoAccess permission={access ? VIEW_NOTES : VIEW_PATIENTS} />
      </div>
    );
  }

  // Records the HIPAA VIEW entry: this page shows every order and result.
  const { session } = access;
  const patient = await getPatientChart(session, patientId, "PatientLabOrders");
  if (!patient) notFound();
  const [orders, timeZone, options] = await Promise.all([
    listLabOrders(session.organizationId, patient.id, labs.canEdit),
    getOrganizationTimezone(session.organizationId),
    labs.canEdit ? loadOrderFormOptions(session, patient.id, patient.primaryProviderId) : null,
  ]);

  return (
    <>
      <PatientChartHeader
        patient={patient}
        today={todayIn(timeZone)}
        canEdit={access.permissions.has(EDIT_PATIENTS)}
        activeTab="labs"
      />
      {!labs.canEdit && (
        <p className="mt-4 rounded-md border border-slate-200 bg-white px-4 py-2 text-xs text-slate-600">
          <span className="font-semibold text-slate-800">View only.</span> Ordering labs and entering results needs the{" "}
          <code className="rounded bg-slate-100 px-1">{EDIT_NOTES}</code> permission.
        </p>
      )}
      <LabsWorkspace
        key={`${session.userId}-${patient.id}`}
        patientId={patient.id}
        initial={orders}
        canEdit={labs.canEdit}
        canSign={labs.canSign}
        options={options}
        timeZone={timeZone}
      />
    </>
  );
}
