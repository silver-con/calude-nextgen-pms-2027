"use client";

import type { ClinicalErrors } from "@/src/lib/clinical-format";
import { normalizeIcd10 } from "@/src/lib/clinical-input";
import { MAX_DIAGNOSES } from "@/src/lib/encounter-format";
import { AddButton, ClinicalCard, EmptyState, SmallButton } from "../clinical/ui";
import { CellInput } from "./cell-input";
import type { DiagnosisRow } from "./draft-state";

export function DiagnosisTable({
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
      title="ICD-10 diagnoses"
      subtitle="In order of importance: 1 is the primary diagnosis"
      action={
        rows.length < MAX_DIAGNOSES && (
          <AddButton
            onClick={() =>
              onChange([
                ...rows,
                { key: crypto.randomUUID(), id: null, icd10Code: "", description: "", addToProblemList: false },
              ])
            }
          >
            Add Diagnosis
          </AddButton>
        )
      }
    >
      {rows.length === 0 && <EmptyState>No diagnoses yet. At least one is needed to sign.</EmptyState>}
      <ol className="space-y-4">
        {rows.map((row, index) => (
          <li key={row.key} className="flex gap-3">
            <span className="mt-6 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-sm font-semibold text-slate-800">
              {index + 1}
            </span>
            <div className="min-w-0 flex-1">
              <div className="grid gap-3 sm:grid-cols-[8rem_1fr]">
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
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={row.addToProblemList}
                    onChange={(event) => update(index, { addToProblemList: event.target.checked })}
                    className="h-4 w-4 accent-teal-700"
                  />
                  Add to Problem List on Sign
                </label>
                <span className="flex gap-1.5">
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
              </div>
            </div>
          </li>
        ))}
      </ol>
    </ClinicalCard>
  );
}
