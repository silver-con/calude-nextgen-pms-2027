import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { NoAccess } from "@/src/components/no-access";
import { isCoverageCurrent, PatientChartHeader } from "@/src/components/patient-banner";
import { SsnReveal } from "@/src/components/ssn-reveal";
import {
  CONTACT_METHOD_LABELS,
  COVERAGE_LABELS,
  COVERAGE_SETUP,
  formatDate,
  languageLabel,
  PRIORITY_LABELS,
  RELATIONSHIP_LABELS,
  todayIn,
} from "@/src/lib/patient-format";
import {
  EDIT_PATIENTS,
  getOrganizationTimezone,
  getPatientAccess,
  getPatientChart,
  type PatientChart,
  VIEW_PATIENTS,
} from "@/src/lib/patients";

export const metadata: Metadata = { title: "Patient chart | NextGen PMS" };

export default function PatientChartPage({ params }: PageProps<"/patients/[patientId]">) {
  return (
    <div className="max-w-6xl">
      <Link href="/patients" className="text-sm font-medium text-teal-700 hover:underline">
        ‹ Patients
      </Link>
      <Suspense fallback={<p className="mt-4 text-sm text-slate-500">Loading chart…</p>}>
        <Chart params={params} />
      </Suspense>
    </div>
  );
}

async function Chart({ params }: Pick<PageProps<"/patients/[patientId]">, "params">) {
  const { patientId } = await params;
  const access = await getPatientAccess(VIEW_PATIENTS);
  if (!access) {
    return (
      <div className="mt-4">
        <NoAccess permission={VIEW_PATIENTS} />
      </div>
    );
  }

  // Records the HIPAA VIEW entry.
  const patient = await getPatientChart(access.session, patientId);
  if (!patient) notFound();
  const today = todayIn(await getOrganizationTimezone(access.session.organizationId));

  return (
    <>
      <PatientChartHeader patient={patient} today={today} canEdit={access.permissions.has(EDIT_PATIENTS)} activeTab="face-sheet" />
      <FaceSheet patient={patient} today={today} />
    </>
  );
}

function FaceSheet({ patient, today }: { patient: PatientChart; today: string }) {
  const address = [
    patient.addressLine1,
    patient.addressLine2,
    [patient.city, [patient.state, patient.postalCode].filter(Boolean).join(" ")].filter(Boolean).join(", "),
  ].filter(Boolean);

  return (
    <div className="mt-5 grid gap-5 lg:grid-cols-3">
      <div className="space-y-5 lg:col-span-2">
        <Card title="Demographics">
          <Details>
            <Detail label="Legal name">
              {[patient.firstName, patient.middleName, patient.lastName].filter(Boolean).join(" ")}
            </Detail>
            <Detail label="Preferred name">{patient.preferredName}</Detail>
            <Detail label="Date of birth">{formatDate(patient.dateOfBirth)}</Detail>
            <Detail label="Gender identity">{patient.genderIdentity}</Detail>
            <Detail label="Preferred language">{languageLabel(patient.preferredLanguage)}</Detail>
            <Detail label="SSN">
              <SsnReveal patientId={patient.id} hasSsn={patient.hasSsn} />
            </Detail>
          </Details>
        </Card>

        <Card title="Contact & Address">
          <Details>
            <Detail label="Mobile phone">{patient.phoneMobile}</Detail>
            <Detail label="Home phone">{patient.phoneHome}</Detail>
            <Detail label="Email">{patient.email}</Detail>
            <Detail label="Preferred contact">
              {patient.preferredContactMethod && CONTACT_METHOD_LABELS[patient.preferredContactMethod]}
            </Detail>
            <Detail label="Address" wide>
              {address.length > 0 && address.map((line) => <span key={line} className="block">{line}</span>)}
            </Detail>
          </Details>
        </Card>
      </div>

      <div className="space-y-5">
        <Card title="Insurance">
          {patient.insurances.length === 0 ? (
            <p className="text-sm text-slate-500">No coverage on file.</p>
          ) : (
            <ul className="space-y-3">
              {patient.insurances.map((insurance) => (
                <li key={insurance.id}>
                  <InsuranceCard insurance={insurance} current={isCoverageCurrent(insurance, today)} />
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Preferred Pharmacy">
          {patient.preferredPharmacyName ? (
            <div className="text-sm">
              <p className="font-medium text-slate-900">{patient.preferredPharmacyName}</p>
              {patient.preferredPharmacyAddress && <p className="text-slate-700">{patient.preferredPharmacyAddress}</p>}
              <p className="mt-1 text-slate-600">
                {[patient.preferredPharmacyPhone, patient.preferredPharmacyNcpdpId && `NCPDP ${patient.preferredPharmacyNcpdpId}`]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
          ) : (
            <p className="text-sm text-slate-500">Not recorded.</p>
          )}
        </Card>

        <Card title="Emergency Contact">
          {patient.emergencyContactName ? (
            <div className="text-sm">
              <p className="font-medium text-slate-900">{patient.emergencyContactName}</p>
              <p className="text-slate-600">
                {[patient.emergencyContactRelationship, patient.emergencyContactPhone].filter(Boolean).join(" · ")}
              </p>
            </div>
          ) : (
            <p className="text-sm text-slate-500">Not recorded.</p>
          )}
        </Card>
      </div>
    </div>
  );
}

function InsuranceCard({ insurance, current }: { insurance: PatientChart["insurances"][number]; current: boolean }) {
  const setup = COVERAGE_SETUP[insurance.coverageType];
  const memberLabel = setup.fields.memberId?.label ?? "Member ID";
  const effectiveLabel = setup.dates.effectiveDate?.label ?? "Effective date";

  return (
    <div className="rounded-md border border-slate-200 p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
          {PRIORITY_LABELS[insurance.priority]} · {COVERAGE_LABELS[insurance.coverageType]}
        </span>
        <span
          className={`rounded-full px-2 py-0.5 text-xs font-medium ${
            current ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"
          }`}
        >
          {current ? "Active" : "Not current"}
        </span>
      </div>
      <p className="mt-1 font-medium text-slate-900">{insurance.payerName}</p>
      {insurance.planName && <p className="text-slate-700">{insurance.planName}</p>}
      {insurance.coverageType !== "SELF_PAY" && (
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
          <PolicyItem label={memberLabel}>{insurance.memberId}</PolicyItem>
          <PolicyItem label={setup.fields.groupNumber?.label ?? "Group number"}>{insurance.groupNumber}</PolicyItem>
          <PolicyItem label="Payer ID">{insurance.payerId}</PolicyItem>
          {setup.holder === "employer" ? (
            <PolicyItem label="Employer">{insurance.policyHolderName}</PolicyItem>
          ) : (
            insurance.relationshipToPatient !== "SELF" && (
              <PolicyItem label="Policyholder">
                {insurance.policyHolderName}
                {insurance.policyHolderDob && ` (DOB ${formatDate(insurance.policyHolderDob)})`} ·{" "}
                {RELATIONSHIP_LABELS[insurance.relationshipToPatient]}
              </PolicyItem>
            )
          )}
          <PolicyItem label={effectiveLabel}>{insurance.effectiveDate && formatDate(insurance.effectiveDate)}</PolicyItem>
          <PolicyItem label="Termination date">
            {insurance.terminationDate && formatDate(insurance.terminationDate)}
          </PolicyItem>
        </dl>
      )}
      {insurance.priority === "TERTIARY" && (
        <p className="mt-2 text-xs text-slate-500">Tertiary coverage can&apos;t be edited in the patient form yet.</p>
      )}
    </div>
  );
}

function PolicyItem({ label, children }: { label: string; children: React.ReactNode }) {
  if (children === null || children === undefined || children === "") return null;
  return (
    <>
      <dt className="text-slate-500">{label}</dt>
      <dd className="text-slate-900">{children}</dd>
    </>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-5">
      <h2 className="mb-3 font-semibold text-slate-900">{title}</h2>
      {children}
    </section>
  );
}

function Details({ children }: { children: React.ReactNode }) {
  return <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">{children}</dl>;
}

function Detail({ label, wide, children }: { label: string; wide?: boolean; children: React.ReactNode }) {
  const empty = children === null || children === undefined || children === "" || children === false;
  return (
    <div className={wide ? "sm:col-span-2" : undefined}>
      <dt className="text-xs font-medium text-slate-500">{label}</dt>
      <dd className="mt-0.5 text-sm text-slate-900">{empty ? <span className="text-slate-400">—</span> : children}</dd>
    </div>
  );
}
