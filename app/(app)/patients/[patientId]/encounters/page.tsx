import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { EncounterList } from "@/src/components/encounters/encounter-list";
import { NewVisitForm } from "@/src/components/encounters/new-visit-form";
import { NoAccess } from "@/src/components/no-access";
import { PatientChartHeader } from "@/src/components/patient-banner";
import { localDateTimeIn } from "@/src/lib/clinical-input";
import { EDIT_NOTES, getNoteAccess, listEncounters, listLocations, VIEW_NOTES } from "@/src/lib/encounters";
import { todayIn } from "@/src/lib/patient-format";
import {
  EDIT_PATIENTS,
  getOrganizationTimezone,
  getPatientAccess,
  getPatientChart,
  listProviders,
  VIEW_PATIENTS,
} from "@/src/lib/patients";

export const metadata: Metadata = { title: "SOAP notes | NextGen PMS" };

export default function EncountersPage({ params }: PageProps<"/patients/[patientId]/encounters">) {
  return (
    <div className="max-w-6xl">
      <Link href="/patients" className="text-sm font-medium text-teal-700 hover:underline">
        ‹ Patients
      </Link>
      <Suspense fallback={<p className="mt-4 text-sm text-slate-500">Loading visits…</p>}>
        <Encounters params={params} />
      </Suspense>
    </div>
  );
}

async function Encounters({ params }: Pick<PageProps<"/patients/[patientId]/encounters">, "params">) {
  const { patientId } = await params;
  const access = await getPatientAccess(VIEW_PATIENTS);
  const notes = access && getNoteAccess(access.permissions);
  if (!access || !notes?.canView) {
    return (
      <div className="mt-4">
        <NoAccess permission={access ? VIEW_NOTES : VIEW_PATIENTS} />
      </div>
    );
  }

  // Records the HIPAA VIEW entry: the list shows chief complaints and codes.
  const { session } = access;
  const patient = await getPatientChart(session, patientId, "PatientEncounters");
  if (!patient) notFound();
  const { organizationId } = session;
  const [encounters, timeZone, providers, locations] = await Promise.all([
    listEncounters(organizationId, patient.id, notes.canEdit),
    getOrganizationTimezone(organizationId),
    notes.canEdit ? listProviders(organizationId) : [],
    notes.canEdit ? listLocations(organizationId) : [],
  ]);
  const defaultProvider = [session.userId, patient.primaryProviderId].find((id) =>
    providers.some((provider) => provider.id === id),
  );

  return (
    <>
      <PatientChartHeader
        patient={patient}
        today={todayIn(timeZone)}
        canEdit={access.permissions.has(EDIT_PATIENTS)}
        activeTab="soap-notes"
      />
      {!notes.canEdit && (
        <p className="mt-4 rounded-md border border-slate-200 bg-white px-4 py-2 text-xs text-slate-600">
          <span className="font-semibold text-slate-800">View only.</span> Only signed notes are shown. Writing notes
          needs the <code className="rounded bg-slate-100 px-1">{EDIT_NOTES}</code> permission.
        </p>
      )}
      <section aria-label="Visits" className="mt-5">
        <NewVisitForm
          key={session.userId}
          patientId={patient.id}
          visitCount={encounters.length}
          canEdit={notes.canEdit}
          providers={providers}
          locations={locations}
          defaults={{
            encounterDate: localDateTimeIn(timeZone),
            providerId: defaultProvider ?? "",
            locationId: locations.length === 1 ? locations[0].id : "",
          }}
        />
        <EncounterList patientId={patient.id} encounters={encounters} timeZone={timeZone} />
      </section>
    </>
  );
}
