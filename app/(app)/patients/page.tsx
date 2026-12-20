import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { NoAccess } from "@/src/components/no-access";
import { PatientSearch } from "@/src/components/patient-search";
import { COVERAGE_LABELS, formatAge, formatDate, fullName, SEX_LABELS, todayIn } from "@/src/lib/patient-format";
import {
  type DirectoryQuery,
  EDIT_PATIENTS,
  getPatientAccess,
  PATIENT_PAGE_SIZE,
  parseDirectoryQuery,
  searchPatients,
  VIEW_PATIENTS,
} from "@/src/lib/patients";

export const metadata: Metadata = { title: "Patients | NextGen PMS" };

export default function PatientsPage({ searchParams }: PageProps<"/patients">) {
  return (
    <div className="max-w-6xl">
      <Suspense fallback={<h1 className="text-xl font-semibold">Patients</h1>}>
        <PatientDirectory searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function PatientDirectory({ searchParams }: Pick<PageProps<"/patients">, "searchParams">) {
  const access = await getPatientAccess(VIEW_PATIENTS);
  if (!access) {
    return (
      <>
        <h1 className="mb-4 text-xl font-semibold">Patients</h1>
        <NoAccess permission={VIEW_PATIENTS} />
      </>
    );
  }

  const query = parseDirectoryQuery(await searchParams);
  const { patients, total, page, pageCount, timezone } = await searchPatients(access.session, query);
  const today = todayIn(timezone);
  const firstShown = (page - 1) * PATIENT_PAGE_SIZE + 1;

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Patients</h1>
          <p className="mt-1 text-sm text-slate-600">
            {total} {query.status} {total === 1 ? "patient" : "patients"}
            {query.q && <> matching &ldquo;{query.q}&rdquo;</>}
          </p>
        </div>
        {access.permissions.has(EDIT_PATIENTS) && (
          <Link
            href="/patients/new"
            className="rounded-md bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800"
          >
            + New Patient
          </Link>
        )}
      </div>

      <PatientSearch q={query.q} status={query.status} />

      {patients.length === 0 ? (
        <p className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-600">
          {query.q ? "No patients match this search." : `No ${query.status} patients yet.`}
        </p>
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="w-full min-w-4xl text-left text-sm">
              <thead className="border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 font-medium">MRN</th>
                  <th className="px-4 py-2.5 font-medium">Name</th>
                  <th className="px-4 py-2.5 font-medium">DOB (age)</th>
                  <th className="px-4 py-2.5 font-medium">Sex</th>
                  <th className="px-4 py-2.5 font-medium">Phone</th>
                  <th className="px-4 py-2.5 font-medium">Primary insurance</th>
                  <th className="px-4 py-2.5 font-medium">Primary provider</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {patients.map((patient) => {
                  const insurance = patient.insurances[0];
                  return (
                    <tr key={patient.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-mono text-xs whitespace-nowrap text-slate-600">{patient.mrn}</td>
                      <td className="px-4 py-3">
                        {/* No prefetch: opening a chart is an audited VIEW. */}
                        <Link
                          href={`/patients/${patient.id}`}
                          prefetch={false}
                          className="font-medium text-teal-800 hover:underline"
                        >
                          {patient.lastName}, {fullName({ ...patient, lastName: "" }).trim()}
                        </Link>
                        {patient.preferredName && (
                          <span className="block text-xs text-slate-500">Goes by {patient.preferredName}</span>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap tabular-nums">
                        {formatDate(patient.dateOfBirth)}{" "}
                        <span className="text-slate-500">({formatAge(patient.dateOfBirth, today)})</span>
                      </td>
                      <td className="px-4 py-3">{SEX_LABELS[patient.administrativeSex]}</td>
                      <td className="px-4 py-3 whitespace-nowrap tabular-nums">
                        {patient.phoneMobile ?? patient.phoneHome ?? <span className="text-slate-400">—</span>}
                      </td>
                      <td className="px-4 py-3">
                        {insurance ? (
                          <>
                            {insurance.payerName}
                            <span className="block text-xs text-slate-500">{COVERAGE_LABELS[insurance.coverageType]}</span>
                          </>
                        ) : (
                          <span className="text-slate-400">None on file</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {patient.primaryProvider ? (
                          `${patient.primaryProvider.firstName} ${patient.primaryProvider.lastName}`
                        ) : (
                          <span className="text-slate-400">Not assigned</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <nav aria-label="Pages" className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600">
            <p>
              Showing {firstShown}–{firstShown + patients.length - 1} of {total}
            </p>
            {pageCount > 1 && (
              <div className="flex items-center gap-4">
                <PageLink query={query} page={page - 1} enabled={page > 1}>
                  ‹ Previous
                </PageLink>
                <span>
                  Page {page} of {pageCount}
                </span>
                <PageLink query={query} page={page + 1} enabled={page < pageCount}>
                  Next ›
                </PageLink>
              </div>
            )}
          </nav>
        </>
      )}
    </>
  );
}

function PageLink({
  query,
  page,
  enabled,
  children,
}: {
  query: DirectoryQuery;
  page: number;
  enabled: boolean;
  children: React.ReactNode;
}) {
  if (!enabled) return <span className="text-slate-400">{children}</span>;

  const params = new URLSearchParams();
  if (query.q) params.set("q", query.q);
  if (query.status === "inactive") params.set("status", "inactive");
  params.set("page", String(page));
  return (
    <Link href={`/patients?${params}`} className="font-medium text-teal-700 hover:underline">
      {children}
    </Link>
  );
}
