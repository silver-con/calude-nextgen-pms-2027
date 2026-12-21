import Link from "next/link";
import { AllergyAlertStrip } from "@/src/components/clinical/allergy-alert-strip";
import { COVERAGE_LABELS, formatAge, formatDate, PRIORITY_LABELS, SEX_LABELS, toIsoDate } from "@/src/lib/patient-format";
import type { PatientChart } from "@/src/lib/patients";

export type ChartTab = "face-sheet" | "clinical" | "soap-notes" | "labs" | "rx";

const CHART_TABS: { label: string; tab?: ChartTab; path?: string }[] = [
  { label: "Face Sheet", tab: "face-sheet", path: "" },
  { label: "Clinical Profile", tab: "clinical", path: "/clinical" },
  { label: "SOAP Notes", tab: "soap-notes", path: "/encounters" },
  { label: "Labs & Orders", tab: "labs", path: "/labs" },
  { label: "Medications & Rx", tab: "rx", path: "/rx" },
  { label: "Documents" },
];

/** A policy counts as active coverage today unless it has not started or has ended. */
export function isCoverageCurrent(
  insurance: { effectiveDate: Date | null; terminationDate: Date | null },
  today: string,
) {
  const starts = insurance.effectiveDate ? toIsoDate(insurance.effectiveDate) : null;
  const ends = insurance.terminationDate ? toIsoDate(insurance.terminationDate) : null;
  return (!starts || starts <= today) && (!ends || ends >= today);
}

/** Sticky chart header: patient banner, clinical alert strip and chart tabs. */
export function PatientChartHeader({
  patient,
  today,
  canEdit,
  activeTab,
}: {
  patient: PatientChart;
  today: string;
  canEdit: boolean;
  activeTab: ChartTab;
}) {
  const provider = patient.primaryProvider
    ? `${patient.primaryProvider.firstName} ${patient.primaryProvider.lastName}`
    : "Not assigned";
  const phone = patient.phoneMobile ?? patient.phoneHome;

  return (
    <div className="sticky top-0 z-10 -mx-4 bg-slate-50 px-4 pt-2 md:-mx-8 md:px-8">
      <section aria-label="Patient banner" className="rounded-t-lg border border-slate-200 bg-white px-5 py-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-xl font-semibold text-slate-900">
              {patient.lastName}, {patient.firstName}
              {patient.middleName && ` ${patient.middleName}`}
              {patient.preferredName && (
                <span className="ml-2 text-base font-normal text-slate-500">&ldquo;{patient.preferredName}&rdquo;</span>
              )}
              {!patient.isActive && (
                <span className="ml-2 rounded bg-slate-200 px-1.5 py-0.5 align-middle text-xs font-medium text-slate-700">
                  Inactive
                </span>
              )}
            </h1>
            <dl className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1 text-sm text-slate-700">
              <BannerItem label="MRN">
                <span className="font-mono">{patient.mrn}</span>
              </BannerItem>
              <BannerItem label="DOB">
                {formatDate(patient.dateOfBirth)} ({formatAge(patient.dateOfBirth, today)})
              </BannerItem>
              <BannerItem label="Sex">{SEX_LABELS[patient.administrativeSex]}</BannerItem>
              <BannerItem label="Phone">{phone ?? "—"}</BannerItem>
              <BannerItem label="Provider">{provider}</BannerItem>
            </dl>
            <ul aria-label="Coverage" className="mt-2 flex flex-wrap gap-1.5">
              {patient.insurances.length === 0 && (
                <li className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">
                  No coverage on file
                </li>
              )}
              {patient.insurances.map((insurance) => {
                const current = isCoverageCurrent(insurance, today);
                return (
                  <li
                    key={insurance.id}
                    className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                      current ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {PRIORITY_LABELS[insurance.priority]}: {insurance.payerName}
                    {insurance.coverageType !== "SELF_PAY" && ` · ${COVERAGE_LABELS[insurance.coverageType]}`}
                    {!current && " (not current)"}
                  </li>
                );
              })}
            </ul>
          </div>
          {canEdit && (
            <Link
              href={`/patients/${patient.id}/edit`}
              prefetch={false}
              className="rounded-md bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800"
            >
              Edit Patient
            </Link>
          )}
        </div>
      </section>

      <AllergyAlertStrip allergies={patient.allergies} nkda={patient.nkdaRecordedAt !== null} />

      <nav aria-label="Chart sections" className="overflow-x-auto rounded-b-lg border border-slate-200 bg-white">
        <ul className="flex min-w-max px-2">
          {CHART_TABS.map(({ label, tab, path }) => (
            <li key={label}>
              {tab === activeTab ? (
                <span
                  aria-current="page"
                  className="block border-b-2 border-teal-700 px-4 py-2.5 text-sm font-semibold text-teal-800"
                >
                  {label}
                </span>
              ) : path !== undefined ? (
                // No prefetch: opening a chart tab is an audited VIEW.
                <Link
                  href={`/patients/${patient.id}${path}`}
                  prefetch={false}
                  className="block border-b-2 border-transparent px-4 py-2.5 text-sm font-medium text-slate-600 hover:border-slate-300 hover:text-slate-900"
                >
                  {label}
                </Link>
              ) : (
                <span className="flex items-center gap-1.5 border-b-2 border-transparent px-4 py-2.5 text-sm text-slate-500">
                  {label}
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">Soon</span>
                </span>
              )}
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}

function BannerItem({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-1.5">
      <dt className="text-slate-500">{label}</dt>
      <dd className="font-medium text-slate-900">{children}</dd>
    </div>
  );
}
