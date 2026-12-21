import type { Metadata } from "next";
import { Suspense } from "react";
import { NoAccess } from "@/src/components/no-access";
import { PrintFacts, PrintNotFound, PrintSection, PrintSheet, PrintTable } from "@/src/components/print/print-sheet";
import { PrintToolbar } from "@/src/components/print/print-toolbar";
import { VIEW_BILLING } from "@/src/lib/billing";
import {
  type ClaimPayer,
  formatCents,
  formatVisitDate,
  PLACE_OF_SERVICE_LABELS,
  SOURCE_LABELS,
  TRANSACTION_TYPE_LABELS,
} from "@/src/lib/billing-format";
import { formatIsoDate } from "@/src/lib/clinical-format";
import { todayIn } from "@/src/lib/patient-format";
import { getPatientAccess } from "@/src/lib/patients";
import { openSuperbillReceipt } from "@/src/lib/superbill-receipt";

// Browsers suggest the title as the PDF's file name, so it never names the patient.
export const metadata: Metadata = { title: "Itemized Superbill Receipt" };

type Props = PageProps<"/billing/[superbillId]/print">;

export default function SuperbillReceiptPage({ params }: Props) {
  return (
    <Suspense fallback={<p className="text-sm text-slate-500">Preparing receipt…</p>}>
      <SuperbillReceipt params={params} />
    </Suspense>
  );
}

async function SuperbillReceipt({ params }: Pick<Props, "params">) {
  const { superbillId } = await params;
  const access = await getPatientAccess(VIEW_BILLING);
  if (!access) return <NoAccess permission={VIEW_BILLING} />;
  // Records the HIPAA EXPORT entry for this claim.
  const receipt = await openSuperbillReceipt(access.session, superbillId);
  if (!receipt) {
    return (
      <PrintNotFound
        title="Claim not found"
        text="It doesn’t exist, or you don’t have access to it."
        href="/billing"
        label="Claims"
      />
    );
  }

  const { claim, letterhead, patientName, entries } = receipt;
  const net = receipt.hasRefunds ? " (after refunds)" : "";
  const isVoid = claim.status === "VOID";
  return (
    <>
      <PrintToolbar backHref={`/billing/${claim.id}`} backLabel="Back to Claim" />
      <PrintSheet
        letterhead={letterhead}
        showTaxId
        title="Itemized Superbill / Receipt"
        banner={isVoid ? "VOID" : claim.status === "DRAFT" ? "DRAFT – NOT FINAL" : undefined}
        details={[
          ["Claim #", claim.claimNumber],
          ["Date of service", formatVisitDate(claim.visitDate, claim.timeZone)],
          ["Place of service", PLACE_OF_SERVICE_LABELS[claim.placeOfServiceCode] ?? claim.placeOfServiceCode],
        ]}
        footer={`Printed ${formatIsoDate(todayIn(claim.timeZone))}.`}
      >
        <PrintSection title="Patient and insurance">
          <PrintFacts
            facts={[
              ["Patient", patientName],
              ["MRN", claim.patient.mrn],
              ["Rendering provider", claim.provider],
              ["Primary insurance", <Payer key="primary" payer={claim.primary} />],
              ["Secondary insurance", claim.secondary ? <Payer key="secondary" payer={claim.secondary} /> : "None"],
            ]}
          />
        </PrintSection>

        <PrintSection title="Diagnoses">
          {claim.diagnoses.length === 0 ? (
            <p>None</p>
          ) : (
            <PrintTable
              headings={["#", "ICD-10", "Description"]}
              rows={claim.diagnoses.map(({ id, sequence, icd10Code, description }) => ({
                key: id,
                cells: [sequence, icd10Code, <span key="text" className="block w-full">{description}</span>],
              }))}
            />
          )}
        </PrintSection>

        <PrintSection title="Charges" note="Dx lists the diagnosis numbers each charge is for">
          {claim.lines.length === 0 ? (
            <p>None</p>
          ) : (
            <PrintTable
              headings={["CPT/HCPCS", "Modifier", "Description", "Dx", ">Units", ">Unit fee", ">Line total"]}
              rows={claim.lines.map((line) => ({
                key: line.id,
                cells: [
                  line.cptCode,
                  line.modifier,
                  line.description,
                  line.diagnosisPointers,
                  line.units,
                  formatCents(line.unitChargeCents),
                  formatCents(line.lineTotalCents),
                ],
              }))}
            />
          )}
        </PrintSection>

        <PrintSection title="Payments and adjustments">
          {entries.length === 0 ? (
            <p>None posted</p>
          ) : (
            <PrintTable
              headings={["Date", "Type", "Source", ">Amount"]}
              rows={entries.map((entry) => ({
                key: entry.id,
                cells: [
                  formatIsoDate(entry.transactionDate),
                  TRANSACTION_TYPE_LABELS[entry.type],
                  entry.deskPayment ?? SOURCE_LABELS[entry.source],
                  // Refunds raise the balance; everything else lowers it.
                  formatCents(entry.type === "REFUND" ? entry.amountCents : -entry.amountCents),
                ],
              }))}
            />
          )}
        </PrintSection>

        <section aria-label="Financial summary" className="mt-5 flex break-inside-avoid print:mt-3 justify-end">
          <dl className="w-full max-w-sm">
            <Amount label="Total charges" cents={claim.totalChargeCents} />
            <Amount label="Contractual adjustments" cents={-receipt.contractualCents} />
            <Amount label="Write-offs" cents={-receipt.writeOffCents} />
            <Amount label={`Insurance payments${net}`} cents={-claim.insurancePaidCents} />
            <Amount label={`Front-desk / patient payments${net}`} cents={-claim.patientPaidCents} />
            <div className="mt-1 flex justify-between gap-4 border-t-2 border-black pt-1 text-base font-bold">
              <dt>{claim.balanceDueCents < 0 ? "Credit balance" : "Remaining balance due"}</dt>
              <dd className="tabular-nums">{formatCents(Math.abs(claim.balanceDueCents))}</dd>
            </div>
            {isVoid && <p className="mt-1 text-xs">This claim was voided. Nothing is owed on it.</p>}
          </dl>
        </section>
      </PrintSheet>
    </>
  );
}

function Payer({ payer }: { payer: ClaimPayer }) {
  return (
    <>
      {payer.name}
      {payer.memberId && <span className="block text-xs font-normal">Member ID {payer.memberId}</span>}
    </>
  );
}

function Amount({ label, cents }: { label: string; cents: number }) {
  return (
    <div className="flex justify-between gap-4 py-0.5">
      <dt>{label}</dt>
      {/* `|| 0` turns -0 into 0, which would print as "-$0.00". */}
      <dd className="tabular-nums">{formatCents(cents || 0)}</dd>
    </div>
  );
}
