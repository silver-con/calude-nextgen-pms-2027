"use client";

import { type ClaimLine, formatCents } from "@/src/lib/billing-format";
import type { ClinicalErrors } from "@/src/lib/clinical-format";
import { MAX_POINTERS, MAX_PROCEDURES } from "@/src/lib/encounter-format";
import { AddButton, ClinicalCard, EmptyState, SmallButton } from "../clinical/ui";
import { CellInput } from "../encounters/cell-input";
import type { DiagnosisRow, LineRow } from "./claim-draft-state";

/** The claim's charge lines, locked. */
export function ClaimLineTable({ rows }: { rows: ClaimLine[] }) {
  return (
    <ClinicalCard title="Charge lines (CPT / HCPCS)">
      {rows.length === 0 ? (
        <EmptyState>No charge lines.</EmptyState>
      ) : (
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-xl text-left text-sm">
            <thead className="border-b border-slate-200 text-xs text-slate-500">
              <tr>
                <th className="py-2 pr-3 font-medium">Code</th>
                <th className="px-3 py-2 font-medium">Modifiers</th>
                <th className="px-3 py-2 font-medium">Description</th>
                <th className="px-3 py-2 font-medium">Dx pointers</th>
                <th className="px-3 py-2 text-right font-medium">Units</th>
                <th className="px-3 py-2 text-right font-medium">Fee</th>
                <th className="py-2 pl-3 text-right font-medium">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((row) => (
                <tr key={row.id}>
                  <td className="py-2.5 pr-3 font-mono font-medium">{row.cptCode}</td>
                  <td className="px-3 py-2.5 font-mono">{row.modifier ?? "—"}</td>
                  <td className="px-3 py-2.5">{row.description}</td>
                  <td className="px-3 py-2.5">{row.diagnosisPointers ?? "—"}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{row.units}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{formatCents(row.unitChargeCents)}</td>
                  <td className="py-2.5 pl-3 text-right font-medium tabular-nums">{formatCents(row.lineTotalCents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </ClinicalCard>
  );
}

/** Units × fee while typing. Null until both are numbers; the server calculates the saved total. */
function previewTotal({ units, fee }: LineRow): number | null {
  const total = Number(units) * Math.round(Number(fee.replace(/[$,\s]/g, "")) * 100);
  return units.trim() && fee.trim() && Number.isFinite(total) ? total : null;
}

export function ClaimLineEditor({
  rows,
  diagnoses,
  errors,
  onChange,
}: {
  rows: LineRow[];
  diagnoses: DiagnosisRow[];
  errors: ClinicalErrors;
  onChange: (rows: LineRow[]) => void;
}) {
  const update = (index: number, patch: Partial<LineRow>) =>
    onChange(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));

  return (
    <ClinicalCard
      title="Charge lines (CPT / HCPCS)"
      subtitle="Fees come from the Fee Schedule and can be changed for this claim"
      action={
        rows.length < MAX_PROCEDURES && (
          <AddButton
            onClick={() =>
              onChange([
                ...rows,
                { key: crypto.randomUUID(), id: null, cptCode: "", modifier: "", description: "", units: "1", fee: "", pointers: [] },
              ])
            }
          >
            Add Line
          </AddButton>
        )
      }
    >
      {rows.length === 0 && <EmptyState>No charge lines yet. At least one is needed to submit.</EmptyState>}
      <ul className="divide-y divide-slate-100">
        {rows.map((row, index) => {
          const name = `lines.${index}`;
          const total = previewTotal(row);
          return (
            <li key={row.key} className="py-4 first:pt-0 last:pb-0">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-[6rem_6.5rem_1fr_4.5rem_7rem]">
                <CellInput
                  label="CPT / HCPCS"
                  value={row.cptCode}
                  maxLength={5}
                  placeholder="99213"
                  error={errors[`${name}.cptCode`]}
                  onChange={(event) => update(index, { cptCode: event.target.value.toUpperCase() })}
                />
                <CellInput
                  label="Modifiers"
                  value={row.modifier}
                  maxLength={15}
                  placeholder="25,95"
                  error={errors[`${name}.modifier`]}
                  onChange={(event) => update(index, { modifier: event.target.value.toUpperCase() })}
                />
                <CellInput
                  label="Description"
                  className="col-span-2 sm:col-span-1"
                  value={row.description}
                  maxLength={300}
                  error={errors[`${name}.description`]}
                  onChange={(event) => update(index, { description: event.target.value })}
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
                  label="Fee per unit ($)"
                  value={row.fee}
                  inputMode="decimal"
                  maxLength={14}
                  placeholder="115.00"
                  error={errors[`${name}.fee`]}
                  onChange={(event) => update(index, { fee: event.target.value })}
                />
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <Pointers
                  line={index + 1}
                  diagnoses={diagnoses}
                  selected={row.pointers}
                  onChange={(pointers) => update(index, { pointers })}
                />
                <span className="flex items-center gap-3 text-sm">
                  <span className="text-slate-600">
                    Total{" "}
                    <strong className="font-semibold text-slate-900 tabular-nums">
                      {total === null ? "—" : formatCents(total)}
                    </strong>
                  </span>
                  <SmallButton tone="danger" onClick={() => onChange(rows.filter((_, i) => i !== index))}>
                    Remove<span className="sr-only"> line {index + 1}</span>
                  </SmallButton>
                </span>
              </div>
              {errors[`${name}.pointers`] && <p className="mt-1 text-xs text-red-700">{errors[`${name}.pointers`]}</p>}
              {row.id !== null && total === 0 && (
                <p className="mt-1 text-xs text-amber-800">This line is $0. {row.cptCode} may have no fee on file.</p>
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
  line,
  diagnoses,
  selected,
  onChange,
}: {
  line: number;
  diagnoses: DiagnosisRow[];
  selected: string[];
  onChange: (keys: string[]) => void;
}) {
  if (diagnoses.length === 0) return <p className="text-xs text-slate-500">Add a diagnosis to link this line.</p>;
  const numbers = selected.map((key) => diagnoses.findIndex((row) => row.key === key) + 1);
  return (
    <div
      role="group"
      aria-label={`Diagnosis pointers for line ${line}`}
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
      <span className={numbers.length > 0 ? "text-slate-500" : "text-amber-800"}>
        {numbers.length > 0 ? `Order: ${numbers.join(",")}` : "None linked"}
      </span>
    </div>
  );
}
