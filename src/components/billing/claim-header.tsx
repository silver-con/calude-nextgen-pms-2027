import Link from "next/link";
import { type ClaimDetail, type ClaimPayer, formatVisitDate, PLACE_OF_SERVICE_LABELS } from "@/src/lib/billing-format";
import { formatDateTime } from "@/src/lib/clinical-format";
import { COVERAGE_LABELS } from "@/src/lib/patient-format";
import { ClinicalCard } from "../clinical/ui";
import { KpiStrip } from "./kpi-strip";

/** Claim details, payers and the claim's totals. */
export function ClaimHeader({
  claim,
  canOpenChart,
  placeOfService,
}: {
  claim: ClaimDetail;
  canOpenChart: boolean;
  /** The draft editor's select. Otherwise the saved value is shown. */
  placeOfService?: React.ReactNode;
}) {
  return (
    <>
      <div className="grid gap-5 lg:grid-cols-2">
        <ClinicalCard title="Claim">
          <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            <Item label="Patient">
              {canOpenChart ? (
                // No prefetch: opening a chart is an audited VIEW.
                <Link href={`/patients/${claim.patient.id}`} prefetch={false} className="text-teal-800 hover:underline">
                  {claim.patient.name}
                </Link>
              ) : (
                claim.patient.name
              )}{" "}
              <span className="font-mono text-xs font-normal whitespace-nowrap text-slate-500">{claim.patient.mrn}</span>
            </Item>
            <Item label="Date of service">{formatVisitDate(claim.visitDate, claim.timeZone)}</Item>
            <Item label="Provider">{claim.provider}</Item>
            <Item label="Facility">{claim.facility}</Item>
            <Item label="Place of service">
              {placeOfService ?? PLACE_OF_SERVICE_LABELS[claim.placeOfServiceCode] ?? claim.placeOfServiceCode}
            </Item>
            <Item label="Created">
              {formatDateTime(claim.createdAt, claim.timeZone)}
              <span className="block text-xs font-normal text-slate-500">by {claim.createdBy}</span>
            </Item>
          </dl>
        </ClinicalCard>
        <ClinicalCard title="Payers">
          <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            <Item label="Primary">
              <Payer payer={claim.primary} />
            </Item>
            <Item label="Secondary">
              {claim.secondary ? <Payer payer={claim.secondary} /> : <span className="font-normal text-slate-500">None</span>}
            </Item>
            <Item label="Submitted">
              {claim.submittedAt ? (
                formatDateTime(claim.submittedAt, claim.timeZone)
              ) : (
                <span className="font-normal text-slate-500">Not submitted</span>
              )}
            </Item>
            {claim.denialReason && (
              <Item label={claim.status === "DENIED" ? "Denial reason" : "Last denial reason"}>
                <span className={claim.status === "DENIED" ? "text-red-800" : undefined}>{claim.denialReason}</span>
              </Item>
            )}
          </dl>
        </ClinicalCard>
      </div>
      <KpiStrip
        label="Claim totals"
        tiles={[
          { label: "Charges", cents: claim.totalChargeCents },
          { label: "Adjustments", cents: claim.adjustmentCents },
          { label: "Insurance Paid", cents: claim.insurancePaidCents },
          { label: "Patient Paid", cents: claim.patientPaidCents },
          { label: "Balance Due", cents: claim.balanceDueCents, strong: true },
        ]}
      />
    </>
  );
}

function Payer({ payer }: { payer: ClaimPayer }) {
  return (
    <>
      {payer.name}
      <span className="block text-xs font-normal text-slate-600">
        {payer.memberId && <>Member ID {payer.memberId}</>}
        {payer.memberId && payer.coverageType && " · "}
        {payer.coverageType && COVERAGE_LABELS[payer.coverageType]}
      </span>
      {payer.outsideCoverageDates && (
        <span className="mt-0.5 block text-xs font-normal text-amber-800">
          The policy&apos;s dates don&apos;t include this visit.
        </span>
      )}
    </>
  );
}

function Item({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="mt-0.5 font-medium text-slate-900">{children}</dd>
    </div>
  );
}
