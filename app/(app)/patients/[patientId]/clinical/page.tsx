import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AllergiesCard } from "@/src/components/clinical/allergies-card";
import { ClinicalProfileProvider } from "@/src/components/clinical/clinical-profile-provider";
import { MedicationsCard } from "@/src/components/clinical/medications-card";
import { ProblemsCard } from "@/src/components/clinical/problems-card";
import { VitalsCard } from "@/src/components/clinical/vitals-card";
import { NoAccess } from "@/src/components/no-access";
import { PatientChartHeader } from "@/src/components/patient-banner";
import { canRecordClinical, loadClinicalProfile, RECORD_CLINICAL } from "@/src/lib/clinical";
import { localDateTimeIn } from "@/src/lib/clinical-input";
import { todayIn } from "@/src/lib/patient-format";
import {
  EDIT_PATIENTS,
  getOrganizationTimezone,
  getPatientAccess,
  getPatientChart,
  VIEW_PATIENTS,
} from "@/src/lib/patients";

export const metadata: Metadata = { title: "Clinical profile | NextGen PMS" };

export default function ClinicalProfilePage({ params }: PageProps<"/patients/[patientId]/clinical">) {
  return (
    <div className="max-w-6xl">
      <Link href="/patients" className="text-sm font-medium text-teal-700 hover:underline">
        ‹ Patients
      </Link>
      <Suspense fallback={<p className="mt-4 text-sm text-slate-500">Loading clinical profile…</p>}>
        <ClinicalProfile params={params} />
      </Suspense>
    </div>
  );
}

async function ClinicalProfile({ params }: Pick<PageProps<"/patients/[patientId]/clinical">, "params">) {
  const { patientId } = await params;
  const access = await getPatientAccess(VIEW_PATIENTS);
  if (!access) {
    return (
      <div className="mt-4">
        <NoAccess permission={VIEW_PATIENTS} />
      </div>
    );
  }

  // Records the HIPAA VIEW entry for the clinical profile.
  const patient = await getPatientChart(access.session, patientId, "PatientClinicalProfile");
  if (!patient) notFound();
  const { organizationId } = access.session;
  const [profile, timeZone] = await Promise.all([
    loadClinicalProfile(organizationId, patient.id),
    getOrganizationTimezone(organizationId),
  ]);
  const today = todayIn(timeZone);
  const canEdit = canRecordClinical(access.permissions);

  return (
    <ClinicalProfileProvider initial={profile}>
      <PatientChartHeader
        patient={patient}
        today={today}
        canEdit={access.permissions.has(EDIT_PATIENTS)}
        activeTab="clinical"
      />
      {!canEdit && (
        <p className="mt-4 rounded-md border border-slate-200 bg-white px-4 py-2 text-xs text-slate-600">
          <span className="font-semibold text-slate-800">View only.</span> Adding or changing clinical information needs
          the <code className="rounded bg-slate-100 px-1">{RECORD_CLINICAL}</code> permission.
        </p>
      )}
      <div className="mt-5 grid items-start gap-5 lg:grid-cols-2">
        <AllergiesCard patientId={patient.id} canEdit={canEdit} timeZone={timeZone} today={today} />
        <ProblemsCard patientId={patient.id} canEdit={canEdit} today={today} />
        <MedicationsCard patientId={patient.id} canEdit={canEdit} today={today} />
        <VitalsCard patientId={patient.id} canEdit={canEdit} timeZone={timeZone} nowLocal={localDateTimeIn(timeZone)} />
      </div>
    </ClinicalProfileProvider>
  );
}
