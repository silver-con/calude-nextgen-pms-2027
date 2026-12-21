import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DocumentsWorkspace } from "@/src/components/documents/documents-workspace";
import { NoAccess } from "@/src/components/no-access";
import { PatientChartHeader } from "@/src/components/patient-banner";
import { getDocumentAccess, listDocuments } from "@/src/lib/documents";
import { todayIn } from "@/src/lib/patient-format";
import {
  EDIT_PATIENTS,
  getOrganizationTimezone,
  getPatientAccess,
  getPatientChart,
  VIEW_PATIENTS,
} from "@/src/lib/patients";
import { listPriorAuths, loadPriorAuthOptions } from "@/src/lib/prior-auths";

export const metadata: Metadata = { title: "Documents | NextGen PMS" };

export default function DocumentsPage({ params }: PageProps<"/patients/[patientId]/documents">) {
  return (
    <div className="max-w-6xl">
      <Link href="/patients" className="text-sm font-medium text-teal-700 hover:underline">
        ‹ Patients
      </Link>
      <Suspense fallback={<p className="mt-4 text-sm text-slate-500">Loading documents…</p>}>
        <Documents params={params} />
      </Suspense>
    </div>
  );
}

async function Documents({ params }: Pick<PageProps<"/patients/[patientId]/documents">, "params">) {
  const { patientId } = await params;
  const access = await getPatientAccess(VIEW_PATIENTS);
  if (!access) {
    return (
      <div className="mt-4">
        <NoAccess permission={VIEW_PATIENTS} />
      </div>
    );
  }

  // Records the HIPAA VIEW entry: this page lists every document and request.
  const { session } = access;
  const patient = await getPatientChart(session, patientId, "PatientDocuments");
  if (!patient) notFound();
  const allowed = getDocumentAccess(access.permissions);
  const [documents, priorAuths, timeZone, options] = await Promise.all([
    listDocuments(session.organizationId, patient.id),
    listPriorAuths(session.organizationId, patient.id),
    getOrganizationTimezone(session.organizationId),
    allowed.canManageAuths ? loadPriorAuthOptions(session, patient) : null,
  ]);
  const today = todayIn(timeZone);

  return (
    <>
      <PatientChartHeader
        patient={patient}
        today={today}
        canEdit={access.permissions.has(EDIT_PATIENTS)}
        activeTab="documents"
      />
      <DocumentsWorkspace
        key={`${session.userId}-${patient.id}`}
        patientId={patient.id}
        documents={documents}
        priorAuths={priorAuths}
        access={allowed}
        options={options}
        today={today}
        timeZone={timeZone}
      />
    </>
  );
}
