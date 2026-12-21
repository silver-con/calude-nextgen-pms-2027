"use client";

import type { ClinicalErrors } from "@/src/lib/clinical-format";
import { MAX_POINTERS, MAX_PROCEDURES } from "@/src/lib/encounter-format";
import { AddButton, ClinicalCard, EmptyState, SmallButton } from "../clinical/ui";
import { CellInput } from "./cell-input";
import type { DiagnosisRow, ProcedureRow } from "./draft-state";

export function ProcedureTable({
  rows,
  diagnoses,
  errors,
  onChange,
}: {
  rows: ProcedureRow[];
  diagnoses: DiagnosisRow[];
  errors: ClinicalErrors;
  onChange: (rows: ProcedureRow[]) => void;
}) {
  const update = (index: number, patch: Partial<ProcedureRow>) =>
    onChange(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));

  return (
    <ClinicalCard
      title="CPT / E&M billing codes"
      subtitle="Link each code to the diagnoses that support it"
      action={
        rows.length < MAX_PROCEDURES && (
          <AddButton
            onClick={() =>
              onChange([
                ...rows,
                {
                  key: crypto.randomUUID(),
                  id: null,
                  cptCode: "",
                  modifier: "",
                  units: "1",
                  description: "",
                  pointers: [],
                },
              ])
            }
          >
            Add Procedure
          </AddButton>
        )
      }
    >
      {rows.length === 0 && <EmptyState>No procedure codes yet.</EmptyState>}
      <ul className="divide-y divide-slate-100">
        {rows.map((row, index) => {
          const name = `procedures.${index}`;
          return (
            <li key={row.key} className="py-4 first:pt-0 last:pb-0">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-[6.5rem_7rem_4.5rem_1fr]">
                <CellInput
                  label="CPT / HCPCS"
                  value={row.cptCode}
                  maxLength={5}
                  placeholder="99213"
                  error={errors[`${name}.cptCode`]}
                  onChange={(event) => update(index, { cptCode: event.target.value.toUpperCase() })}
                />
                <CellInput
                  label="Modifier"
                  value={row.modifier}
                  maxLength={15}
                  placeholder="25,95"
                  error={errors[`${name}.modifier`]}
                  onChange={(event) => update(index, { modifier: event.target.value.toUpperCase() })}
                />
                <CellInput
                  label="Units"
                  value={row.units}
                  inputMode="numeric"
                  maxLength={3}
                  error={errors[`${name}.units`]}
                  onChange={(event) => update(index, { units: event.target.value })}
                />
                <CellInput
                  label="Description"
                  className="col-span-2 sm:col-span-1"
                  value={row.description}
                  maxLength={300}
                  error={errors[`${name}.description`]}
                  onChange={(event) => update(index, { description: event.target.value })}
                />
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <Pointers
                  procedure={index + 1}
                  diagnoses={diagnoses}
                  selected={row.pointers}
                  onChange={(pointers) => update(index, { pointers })}
                />
                <SmallButton tone="danger" onClick={() => onChange(rows.filter((_, i) => i !== index))}>
                  Remove<span className="sr-only"> procedure {index + 1}</span>
                </SmallButton>
              </div>
              {errors[`${name}.pointers`] && (
                <p className="mt-1 text-xs text-red-700">{errors[`${name}.pointers`]}</p>
              )}
            </li>
          );
        })}
      </ul>
    </ClinicalCard>
  );
}

/** Diagnosis pointers. The order they are clicked is the pointer order. */
function Pointers({
  procedure,
  diagnoses,
  selected,
  onChange,
}: {
  procedure: number;
  diagnoses: DiagnosisRow[];
  selected: string[];
  onChange: (keys: string[]) => void;
}) {
  if (diagnoses.length === 0) return <p className="text-xs text-slate-500">Add a diagnosis to link this code.</p>;
  const numbers = selected.map((key) => diagnoses.findIndex((row) => row.key === key) + 1);
  return (
    <div
      role="group"
      aria-label={`Diagnosis pointers for procedure ${procedure}`}
      className="flex flex-wrap items-center gap-1.5 text-xs text-slate-700"
    >
      <span className="font-medium">Dx pointers</span>
      {diagnoses.map(({ key, icd10Code }, index) => {
        const on = selected.includes(key);
        return (
          <button
            key={key}
            type="button"
            aria-pressed={on}
            title={icd10Code || undefined}
            disabled={!on && selected.length >= MAX_POINTERS}
            onClick={() => onChange(on ? selected.filter((other) => other !== key) : [...selected, key])}
            className={`h-7 min-w-7 rounded border px-1.5 font-medium disabled:opacity-40 ${
              on ? "border-teal-700 bg-teal-700 text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            {index + 1}
          </button>
        );
      })}
      <span className="text-slate-500">{numbers.length > 0 ? `Order: ${numbers.join(",")}` : "None linked"}</span>
    </div>
  );
}
