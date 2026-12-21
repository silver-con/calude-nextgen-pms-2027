import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ClinicalContext } from "@/src/components/encounters/clinical-context";
import { EncounterWorkspace } from "@/src/components/encounters/encounter-workspace";
import { NoAccess } from "@/src/components/no-access";
import { PatientChartHeader } from "@/src/components/patient-banner";
import { loadClinicalProfile } from "@/src/lib/clinical";
import { getNoteAccess, listLocations, loadEncounter, VIEW_NOTES } from "@/src/lib/encounters";
import { loadNoteTasks } from "@/src/lib/encounter-tasks";
import { todayIn } from "@/src/lib/patient-format";
import {
  EDIT_PATIENTS,
  getOrganizationTimezone,
  getPatientAccess,
  getPatientChart,
  listProviders,
  VIEW_PATIENTS,
} from "@/src/lib/patients";

export const metadata: Metadata = { title: "SOAP note | NextGen PMS" };

type Props = PageProps<"/patients/[patientId]/encounters/[encounterId]">;

export default function EncounterPage({ params }: Props) {
  return (
    <div className="max-w-7xl">
      <Suspense fallback={<p className="mt-4 text-sm text-slate-500">Loading note…</p>}>
        <EncounterNote params={params} />
      </Suspense>
    </div>
  );
}

async function EncounterNote({ params }: Pick<Props, "params">) {
  const { patientId, encounterId } = await params;
  const access = await getPatientAccess(VIEW_PATIENTS);
  const notes = access && getNoteAccess(access.permissions);
  if (!access || !notes?.canView) return <NoAccess permission={access ? VIEW_NOTES : VIEW_PATIENTS} />;

  const { session } = access;
  const { organizationId } = session;
  // Checks that the note belongs to this patient before anything is recorded.
  const encounter = await loadEncounter(organizationId, patientId, encounterId, notes.canEdit);
  // Not notFound(): its 404 would stay on screen after the dev role switcher
  // changes to someone who may open the note. Hidden drafts get the same message.
  if (!encounter) {
    return (
      <div className="rounded-lg border border-slate-200 bg-white p-6">
        <h1 className="font-semibold text-slate-900">Visit not found</h1>
        <p className="mt-1 text-sm text-slate-600">It doesn&rsquo;t exist, or you don&rsquo;t have access to it.</p>
        <Link href="/patients" className="mt-4 inline-block text-sm font-medium text-teal-700 hover:underline">
          ‹ Patients
        </Link>
      </div>
    );
  }
  // Records the HIPAA VIEW entry for this encounter.
  const patient = await getPatientChart(session, patientId, "Encounter", encounter.id);
  if (!patient) notFound();

  const isEditable = notes.canEdit && encounter.status === "DRAFT";
  const [profile, tasks, timeZone, providers, locations] = await Promise.all([
    loadClinicalProfile(organizationId, patient.id),
    loadNoteTasks(organizationId, encounter.id),
    getOrganizationTimezone(organizationId),
    isEditable ? listProviders(organizationId, encounter.provider.id) : [],
    isEditable ? listLocations(organizationId, encounter.location.id) : [],
  ]);

  return (
    <>
      <Link
        href={`/patients/${patient.id}/encounters`}
        prefetch={false}
        className="text-sm font-medium text-teal-700 hover:underline"
      >
        ‹ All visits
      </Link>
      <PatientChartHeader
        patient={patient}
        today={todayIn(timeZone)}
        canEdit={access.permissions.has(EDIT_PATIENTS)}
        activeTab="soap-notes"
      />
      {/* A new version or another user starts fresh; Next.js otherwise keeps the old editor state. */}
      <EncounterWorkspace
        key={`${session.userId}:${encounter.id}:${encounter.updatedAt}`}
        patientId={patient.id}
        initial={encounter}
        initialTasks={tasks}
        canEdit={notes.canEdit}
        canSign={notes.canSign}
        currentUser={{ id: session.userId, name: `${session.firstName} ${session.lastName}` }}
        providers={providers}
        locations={locations}
        timeZone={timeZone}
        context={
          <ClinicalContext
            allergies={profile.allergies}
            nkda={profile.nkda !== null}
            medications={profile.medications}
            vitals={profile.vitals}
            timeZone={timeZone}
          />
        }
      />
    </>
  );
}
