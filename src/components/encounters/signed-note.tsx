"use client";

import { formatDateTime } from "@/src/lib/clinical-format";
import { type EncounterDetail, SOAP_FIELDS, SOAP_LABELS, VISIT_TYPE_LABELS } from "@/src/lib/encounter-format";
import { ClinicalCard, EmptyState } from "../clinical/ui";
import { StatusBadge } from "./status-badge";

/** The locked note, exactly as it was signed. */
export function SignedNote({ encounter, timeZone }: { encounter: EncounterDetail; timeZone: string }) {
  const { diagnoses, procedures } = encounter;
  return (
    <>
      <ClinicalCard title="Visit" action={<StatusBadge status={encounter.status} />}>
        <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
          <Item label="Date">{formatDateTime(encounter.encounterDate, timeZone)}</Item>
          <Item label="Facility">{encounter.location.name}</Item>
          <Item label="Provider">{encounter.provider.name}</Item>
          <Item label="Visit type">{VISIT_TYPE_LABELS[encounter.visitType]}</Item>
          <Item label="Chief complaint" className="sm:col-span-2">
            {encounter.chiefComplaint}
          </Item>
        </dl>
        {encounter.signedAt && (
          <p className="mt-4 border-t border-slate-100 pt-3 text-sm text-slate-700">
            Signed by <strong className="text-slate-900">{encounter.signedBy}</strong> on{" "}
            {formatDateTime(encounter.signedAt, timeZone)}
          </p>
        )}
      </ClinicalCard>

      {SOAP_FIELDS.map((field) => (
        <ClinicalCard key={field} title={SOAP_LABELS[field]}>
          <p className="text-sm leading-relaxed break-words whitespace-pre-wrap text-slate-900">
            {encounter[field] ?? <span className="text-slate-500">Not recorded</span>}
          </p>
        </ClinicalCard>
      ))}

      <ClinicalCard title="ICD-10 diagnoses">
        {diagnoses.length === 0 ? (
          <EmptyState>No diagnoses on this visit.</EmptyState>
        ) : (
          <Table headings={["#", "Code", "Description"]}>
            {diagnoses.map(({ id, sequence, icd10Code, description }) => (
              <tr key={id} className="align-top">
                <td className="py-1.5 pr-4 text-slate-600">{sequence}</td>
                <td className="py-1.5 pr-4 font-mono">{icd10Code}</td>
                <td className="py-1.5">{description}</td>
              </tr>
            ))}
          </Table>
        )}
      </ClinicalCard>

      <ClinicalCard title="CPT / E&M billing codes">
        {procedures.length === 0 ? (
          <EmptyState>No procedure codes on this visit.</EmptyState>
        ) : (
          <Table headings={["Code", "Modifier", "Units", "Dx", "Description"]}>
            {procedures.map(({ id, cptCode, modifier, units, linkedDiagnosisSequence, description }) => (
              <tr key={id} className="align-top">
                <td className="py-1.5 pr-4 font-mono">{cptCode}</td>
                <td className="py-1.5 pr-4 font-mono">{modifier ?? "—"}</td>
                <td className="py-1.5 pr-4">{units}</td>
                <td className="py-1.5 pr-4">{linkedDiagnosisSequence ?? "—"}</td>
                <td className="py-1.5">{description}</td>
              </tr>
            ))}
          </Table>
        )}
      </ClinicalCard>
    </>
  );
}

function Item({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={className}>
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="font-medium text-slate-900">{children || "—"}</dd>
    </div>
  );
}

function Table({ headings, children }: { headings: string[]; children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm text-slate-900">
        <thead className="text-xs text-slate-500">
          <tr>
            {headings.map((heading) => (
              <th key={heading} scope="col" className="pr-4 pb-1 font-medium">
                {heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">{children}</tbody>
      </table>
    </div>
  );
}
