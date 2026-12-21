import type { Metadata } from "next";
import { Suspense } from "react";
import { NoAccess } from "@/src/components/no-access";
import { PrintFacts, PrintNotFound, PrintSection, PrintSheet, PrintTable } from "@/src/components/print/print-sheet";
import { PrintToolbar } from "@/src/components/print/print-toolbar";
import { formatDateTime, formatIsoDate, SEVERITY_LABELS } from "@/src/lib/clinical-format";
import { canPrintSummary, PRINT_SUMMARY } from "@/src/lib/appointments";
import { getNoteAccess, VIEW_NOTES } from "@/src/lib/encounters";
import { formatPhone, todayIn } from "@/src/lib/patient-format";
import { getPatientAccess, VIEW_PATIENTS } from "@/src/lib/patients";
import { openVisitSummary } from "@/src/lib/visit-summary";

// Browsers suggest the title as the PDF's file name, so it never names the patient.
export const metadata: Metadata = { title: "After-Visit Summary" };

type Props = PageProps<"/patients/[patientId]/encounters/[encounterId]/print">;

export default function VisitSummaryPage({ params }: Props) {
  return (
    <Suspense fallback={<p className="text-sm text-slate-500">Preparing summary…</p>}>
      <VisitSummary params={params} />
    </Suspense>
  );
}

async function VisitSummary({ params }: Pick<Props, "params">) {
  const { patientId, encounterId } = await params;
  const access = await getPatientAccess(VIEW_PATIENTS);
  if (!access || !canPrintSummary(access.permissions)) {
    return <NoAccess permission={access ? `${VIEW_NOTES} or ${PRINT_SUMMARY}` : VIEW_PATIENTS} />;
  }
  // Records the HIPAA EXPORT entry for this visit.
  const summary = await openVisitSummary(access.session, patientId, encounterId);
  if (!summary) {
    return (
      <PrintNotFound
        title="Visit summary not available"
        text="The visit doesn’t exist, isn’t signed yet, or you don’t have access to it."
        href="/patients"
        label="Patients"
      />
    );
  }

  const { encounter, letterhead, patient, allergies, vitals, procedures, prescriptions, timeZone } = summary;
  const today = formatIsoDate(todayIn(timeZone));
  return (
    <>
      {/* summary.print opens only the handout, never the note. */}
      {getNoteAccess(access.permissions).canView ? (
        <PrintToolbar backHref={`/patients/${patientId}/encounters/${encounter.id}`} backLabel="Back to Note" />
      ) : (
        <PrintToolbar backHref="/schedule" backLabel="Back to Schedule" />
      )}
      <PrintSheet
        letterhead={letterhead}
        title="After-Visit Summary"
        details={[
          ["Visit date", formatIsoDate(summary.visitDay)],
          ["Provider", encounter.provider.name],
        ]}
        footer={`${encounter.signedAt ? `Signed by ${encounter.signedBy} on ${formatDateTime(encounter.signedAt, timeZone)}. ` : ""}Printed ${today}.`}
      >
        <PrintSection title="Patient">
          <PrintFacts
            facts={[
              ["Name", patient.name],
              ["Date of birth", patient.dob],
              ["Age at visit", patient.age],
              ["MRN", patient.mrn],
            ]}
          />
        </PrintSection>

        <PrintSection title="Allergies" note={`As of ${today}`}>
          {summary.isNkda && <p className="font-medium">No known drug allergies (NKDA)</p>}
          {!summary.isNkda && allergies.length === 0 && <p>Allergies not reviewed</p>}
          <ul className="list-disc pl-5">
            {allergies.map(({ id, substanceName, severity, reaction }) => (
              <li key={id}>
                <span className="font-medium">{substanceName}</span>
                {(severity || reaction) && ` – ${[severity && SEVERITY_LABELS[severity], reaction].filter(Boolean).join(", ")}`}
              </li>
            ))}
          </ul>
        </PrintSection>

        <PrintSection title="Vitals" note="Taken on the visit date">
          {vitals.length > 0 ? <PrintFacts facts={vitals} /> : <p>None recorded</p>}
        </PrintSection>

        <PrintSection title="Diagnoses">
          <ol className="list-decimal pl-5">
            {encounter.diagnoses.map(({ id, description, icd10Code }) => (
              <li key={id}>
                {description} <span className="text-slate-700">({icd10Code})</span>
              </li>
            ))}
          </ol>
        </PrintSection>

        {procedures.length > 0 && (
          <PrintSection title="Done at this visit">
            <ul className="list-disc pl-5">
              {procedures.map(({ id, title, completedAt }) => (
                <li key={id}>
                  {title} <span className="text-slate-700">({formatDateTime(completedAt, timeZone)})</span>
                </li>
              ))}
            </ul>
          </PrintSection>
        )}

        <PrintSection title="Provider’s assessment">
          <NoteText>{encounter.assessment}</NoteText>
        </PrintSection>
        <PrintSection title="Your plan and care instructions">
          <NoteText>{encounter.plan}</NoteText>
        </PrintSection>

        {encounter.amendments.length > 0 && (
          <PrintSection title="Updates to this note" note="Added after the note was signed">
            <ol className="space-y-3">
              {encounter.amendments.map(({ id, reason, amendmentText, amendedBy, createdAt }) => (
                <li key={id}>
                  <p className="break-after-avoid text-xs text-slate-700">
                    {formatDateTime(createdAt, timeZone)}, {amendedBy}. Reason: {reason}
                  </p>
                  <NoteText>{amendmentText}</NoteText>
                </li>
              ))}
            </ol>
          </PrintSection>
        )}

        <PrintSection title="Prescriptions from this visit">
          {prescriptions.length === 0 ? (
            <p>None</p>
          ) : (
            <PrintTable
              headings={["Medication", "Directions", "Quantity", ">Refills", "Pharmacy"]}
              rows={prescriptions.map((rx) => ({
                key: rx.id,
                cells: [
                  <span key="name" className="font-medium">
                    {rx.medicationName}
                    {!rx.medicationName.toLowerCase().includes(rx.strength.toLowerCase()) && ` ${rx.strength}`}
                  </span>,
                  rx.sig,
                  `${rx.quantity} ${rx.quantityUnit}`,
                  rx.refills,
                  <>
                    {rx.pharmacyName}
                    {rx.pharmacyPhone && <span className="block whitespace-nowrap">{formatPhone(rx.pharmacyPhone)}</span>}
                  </>,
                ],
              }))}
            />
          )}
        </PrintSection>
      </PrintSheet>
    </>
  );
}

function NoteText({ children }: { children: string | null }) {
  return <p className="leading-relaxed break-words print:leading-snug whitespace-pre-wrap">{children ?? "Not recorded"}</p>;
}
