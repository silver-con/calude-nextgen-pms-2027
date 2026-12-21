"use client";

import type { ClaimDiagnosis } from "@/src/lib/billing-format";
import type { ClinicalErrors } from "@/src/lib/clinical-format";
import { normalizeIcd10 } from "@/src/lib/clinical-input";
import { MAX_DIAGNOSES } from "@/src/lib/encounter-format";
import { AddButton, ClinicalCard, EmptyState, SmallButton } from "../clinical/ui";
import { CellInput } from "../encounters/cell-input";
import type { DiagnosisRow } from "./claim-draft-state";

const Position = ({ children }: { children: React.ReactNode }) => (
  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-100 text-sm font-semibold text-slate-800">
    {children}
  </span>
);

/** The claim's codes, locked. */
export function ClaimDiagnosisList({ rows }: { rows: ClaimDiagnosis[] }) {
  return (
    <ClinicalCard title="Claim diagnoses (ICD-10)">
      {rows.length === 0 && <EmptyState>No diagnoses.</EmptyState>}
      <ol className="space-y-2 text-sm">
        {rows.map((row) => (
          <li key={row.id} className="flex items-center gap-3">
            <Position>{row.sequence}</Position>
            <span className="w-20 font-mono font-medium">{row.icd10Code}</span>
            <span className="min-w-0">{row.description}</span>
          </li>
        ))}
      </ol>
    </ClinicalCard>
  );
}

export function ClaimDiagnosisEditor({
  rows,
  errors,
  onChange,
}: {
  rows: DiagnosisRow[];
  errors: ClinicalErrors;
  onChange: (rows: DiagnosisRow[]) => void;
}) {
  const update = (index: number, patch: Partial<DiagnosisRow>) =>
    onChange(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));

  function move(index: number, by: -1 | 1) {
    const next = [...rows];
    [next[index], next[index + by]] = [next[index + by], next[index]];
    onChange(next);
  }

  return (
    <ClinicalCard
      title="Claim diagnoses (ICD-10)"
      subtitle="1 is the primary diagnosis. Changes here never alter the signed SOAP note."
      action={
        rows.length < MAX_DIAGNOSES && (
          <AddButton
            onClick={() => onChange([...rows, { key: crypto.randomUUID(), id: null, icd10Code: "", description: "" }])}
          >
            Add Diagnosis
          </AddButton>
        )
      }
    >
      {rows.length === 0 && <EmptyState>No diagnoses. Every charge line needs at least one.</EmptyState>}
      <ol className="space-y-3">
        {rows.map((row, index) => (
          <li key={row.key} className="flex flex-wrap items-start gap-3">
            <span className="mt-6">
              <Position>{index + 1}</Position>
            </span>
            <div className="grid min-w-60 flex-1 gap-3 sm:grid-cols-[8rem_1fr]">
              <CellInput
                label="ICD-10 code"
                value={row.icd10Code}
                maxLength={10}
                placeholder="E11.9"
                error={errors[`diagnoses.${index}.icd10Code`]}
                onChange={(event) => update(index, { icd10Code: event.target.value })}
                onBlur={() => update(index, { icd10Code: normalizeIcd10(row.icd10Code) })}
              />
              <CellInput
                label="Description"
                value={row.description}
                maxLength={300}
                error={errors[`diagnoses.${index}.description`]}
                onChange={(event) => update(index, { description: event.target.value })}
              />
            </div>
            <span className="mt-6 flex gap-1.5">
              <SmallButton disabled={index === 0} onClick={() => move(index, -1)}>
                <span aria-hidden>↑</span>
                <span className="sr-only">Move diagnosis {index + 1} up</span>
              </SmallButton>
              <SmallButton disabled={index === rows.length - 1} onClick={() => move(index, 1)}>
                <span aria-hidden>↓</span>
                <span className="sr-only">Move diagnosis {index + 1} down</span>
              </SmallButton>
              <SmallButton tone="danger" onClick={() => onChange(rows.filter((_, i) => i !== index))}>
                Remove<span className="sr-only"> diagnosis {index + 1}</span>
              </SmallButton>
            </span>
          </li>
        ))}
      </ol>
    </ClinicalCard>
  );
}
