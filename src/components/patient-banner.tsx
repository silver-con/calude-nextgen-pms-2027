import Link from "next/link";
import { COVERAGE_LABELS, formatAge, formatDate, PRIORITY_LABELS, SEX_LABELS, toIsoDate } from "@/src/lib/patient-format";
import type { PatientChart } from "@/src/lib/patients";

const CHART_TABS = [
  { label: "Face Sheet", built: true },
  { label: "Clinical Profile", built: false },
  { label: "SOAP Notes", built: false },
  { label: "Labs & Orders", built: false },
  { label: "Medications & Rx", built: false },
  { label: "Documents", built: false },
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
}: {
  patient: PatientChart;
  today: string;
  canEdit: boolean;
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

      <div
        role="status"
        aria-label="Clinical alerts"
        className="flex flex-wrap items-center gap-x-3 gap-y-1 border-x border-amber-200 bg-amber-50 px-5 py-2 text-sm text-amber-900"
      >
        <span className="font-semibold">Clinical alerts</span>
        <span className="text-amber-800">
          Allergies, problems and care alerts will appear here once the Clinical Profile is available.
        </span>
      </div>

      <nav aria-label="Chart sections" className="overflow-x-auto rounded-b-lg border border-slate-200 bg-white">
        <ul className="flex min-w-max px-2">
          {CHART_TABS.map(({ label, built }) => (
            <li key={label}>
              {built ? (
                <span
                  aria-current="page"
                  className="block border-b-2 border-teal-700 px-4 py-2.5 text-sm font-semibold text-teal-800"
                >
                  {label}
                </span>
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
