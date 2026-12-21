"use client";

import { useState } from "react";
import { correctResultAction, type OrderRef, recordResultsAction } from "@/app/(app)/patients/[patientId]/labs/actions";
import type { ClinicalErrors } from "@/src/lib/clinical-format";
import { expectedAnalytes } from "@/src/lib/lab-catalog";
import {
  currentResults,
  FLAG_LABELS,
  type LabOrderItem,
  type LabResultRow,
  type LabTestItem,
  type ResultFields,
} from "@/src/lib/lab-format";
import { Notice } from "../clinical/ui";
import { CellInput } from "../encounters/cell-input";
import { INPUT_CLASS } from "../form-fields";
import { type OnSaved, useLabSave } from "./use-lab-save";

type Row = ResultFields & { key: string; labOrderTestId: string; isCustom: boolean };

const emptyRow = (labOrderTestId: string, analyte = { analyteName: "", loincCode: "", unit: "" }): Row => ({
  ...analyte,
  key: crypto.randomUUID(),
  labOrderTestId,
  isCustom: !analyte.analyteName,
  resultValue: "",
  referenceRange: "",
  abnormalFlag: "",
  notes: "",
});

/** The analytes still waiting for a result, by test. */
function expectedRows(order: LabOrderItem): Row[] {
  const done = new Set(currentResults(order.results).map((row) => `${row.labOrderTestId} ${row.analyteName.toLowerCase()}`));
  return order.tests.flatMap((test) =>
    expectedAnalytes(test)
      .filter(({ analyteName }) => !done.has(`${test.id} ${analyteName.toLowerCase()}`))
      .map((analyte) => emptyRow(test.id, analyte)),
  );
}

const isFilled = (row: Row) => [row.resultValue, row.referenceRange, row.abnormalFlag, row.notes].some((value) => value.trim());

/** Enters results by panel. Rows left blank are not saved. */
export function RecordResultsForm({
  order,
  orderRef,
  nowLocal,
  onSaved,
  onDirtyChange,
  onClose,
}: {
  order: LabOrderItem;
  orderRef: OrderRef;
  /** The clinic's current time, YYYY-MM-DDTHH:mm. */
  nowLocal: string;
  onSaved: OnSaved;
  onDirtyChange: (dirty: boolean) => void;
  onClose: () => void;
}) {
  const alreadyFinal = order.status === "FINAL_RESULTS";
  const [rows, setRows] = useState(() => expectedRows(order));
  const [resultedAt, setResultedAt] = useState(nowLocal);
  const [isFinal, setIsFinal] = useState(true);
  const { pending, errors, setErrors, save } = useLabSave(onSaved);
  const filled = rows.filter(isFilled).length;
  const waiting = order.tests.filter(
    ({ id }) =>
      !order.results.some(({ labOrderTestId }) => labOrderTestId === id) &&
      !rows.some((row) => row.labOrderTestId === id && isFilled(row)),
  );

  function change(next: Row[]) {
    // Row errors are keyed by position, so they stop matching once rows move.
    if (next.length !== rows.length) setErrors({});
    setRows(next);
    onDirtyChange(next.some(isFilled));
  }
  const setRow = (key: string, patch: Partial<Row>) =>
    change(rows.map((row) => (row.key === key ? { ...row, ...patch } : row)));

  function submit() {
    // Extra fields (key, isCustom) are ignored by the server's form checks.
    save(() => recordResultsAction(orderRef, { resultedAt, isFinal, rows }));
  }

  return (
    <section aria-label="Record results" className="mt-4 rounded-md border border-teal-200 bg-teal-50/40 p-4">
      <h3 className="text-sm font-semibold text-slate-900">Record results</h3>
      <p className="mb-3 text-xs text-slate-600">Copy values from the lab&apos;s report. Rows left blank are not saved.</p>
      {errors.form && <Notice tone="error">{errors.form}</Notice>}
      <fieldset disabled={pending} className="min-w-0">
        <legend className="sr-only">Results for {order.orderNumber}</legend>
        <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
          <CellInput
            label="Reported by the lab"
            type="datetime-local"
            value={resultedAt}
            error={errors.resultedAt}
            onChange={(event) => setResultedAt(event.target.value)}
          />
          {!alreadyFinal && (
            <div role="radiogroup" aria-label="Report status" className="flex flex-wrap gap-4 pb-1.5 text-sm text-slate-800">
              {[
                { value: true, label: "Final results" },
                { value: false, label: "Partial (more to come)" },
              ].map(({ value, label }) => (
                <label key={label} className="flex items-center gap-1.5">
                  <input type="radio" name={`${order.id}-final`} checked={isFinal === value} onChange={() => setIsFinal(value)} className="accent-teal-700" />
                  {label}
                </label>
              ))}
            </div>
          )}
        </div>
        {isFinal && filled > 0 && waiting.length > 0 && (
          <p role="status" className="mt-3 text-xs font-medium text-amber-800">
            No result entered for {waiting.map(({ testName }) => testName).join(", ")}.
            {!alreadyFinal && " Choose Partial if more results are coming."}
          </p>
        )}

        {order.tests.map((test) => (
          <PanelRows
            key={test.id}
            test={test}
            rows={rows.map((row, index) => ({ row, index })).filter(({ row }) => row.labOrderTestId === test.id)}
            errors={errors}
            setRow={setRow}
            onRemove={(key) => change(rows.filter((row) => row.key !== key))}
            onAdd={() => change([...rows, emptyRow(test.id)])}
          />
        ))}
      </fieldset>
      <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
        <span className="mr-auto text-xs text-slate-600">
          {filled} result{filled === 1 ? "" : "s"} entered
        </span>
        <button type="button" onClick={onClose} disabled={pending} className="rounded-md px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100">
          Close
        </button>
        <button
          type="button"
          onClick={submit}
          disabled={pending}
          className="rounded-md bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-60"
        >
          {pending ? "Saving…" : "Save Results"}
        </button>
      </div>
    </section>
  );
}

function PanelRows({
  test,
  rows,
  errors,
  setRow,
  onRemove,
  onAdd,
}: {
  test: LabTestItem;
  rows: { row: Row; index: number }[];
  errors: ClinicalErrors;
  setRow: (key: string, patch: Partial<Row>) => void;
  onRemove: (key: string) => void;
  onAdd: () => void;
}) {
  return (
    <div className="mt-4">
      <h4 className="text-sm font-semibold text-slate-900">{test.testName}</h4>
      {rows.length === 0 && <p className="mt-1 text-xs text-slate-500">Every usual analyte has a result.</p>}
      <ul className="mt-1 divide-y divide-slate-200">
        {rows.map(({ row, index }) => {
          const error = (name: string) => errors[`rows.${index}.${name}`];
          return (
            <li key={row.key}>
              <div
                role="group"
                aria-label={row.analyteName || "New analyte"}
                className="grid items-start gap-2 py-2 sm:grid-cols-2 lg:grid-cols-[1.3fr_0.8fr_0.9fr_1.1fr_1.2fr_1.2fr]"
              >
                {row.isCustom ? (
                  <div>
                    <CellInput label="Analyte" value={row.analyteName} maxLength={200} error={error("analyteName")} onChange={(event) => setRow(row.key, { analyteName: event.target.value })} />
                    <button type="button" onClick={() => onRemove(row.key)} className="mt-1 text-xs font-medium text-red-700 hover:underline">
                      Remove row
                    </button>
                  </div>
                ) : (
                  <p className="text-sm font-medium text-slate-900 lg:pt-6">
                    {row.analyteName}
                    {row.loincCode && <span className="block font-mono text-xs font-normal text-slate-500">{row.loincCode}</span>}
                  </p>
                )}
                <ValueFields values={row} error={error} onChange={(patch) => setRow(row.key, patch)} />
              </div>
            </li>
          );
        })}
      </ul>
      <button type="button" onClick={onAdd} className="mt-1 text-xs font-medium text-teal-800 hover:underline">
        + Add analyte
      </button>
    </div>
  );
}

type Values = Omit<ResultFields, "analyteName" | "loincCode">;

/** Value, unit, reference range, flag and note. The flag starts empty so it is always a deliberate choice. */
function ValueFields({
  values,
  error,
  onChange,
}: {
  values: Values;
  error: (name: string) => string | undefined;
  onChange: (patch: Partial<Values>) => void;
}) {
  const text = (name: keyof Values, label: string, maxLength: number) => (
    <CellInput label={label} value={values[name]} maxLength={maxLength} error={error(name)} onChange={(event) => onChange({ [name]: event.target.value })} />
  );
  return (
    <>
      {text("resultValue", "Value", 100)}
      {text("unit", "Unit", 50)}
      {text("referenceRange", "Reference range", 100)}
      <label className="block text-xs font-medium text-slate-700">
        Flag
        <select
          value={values.abnormalFlag}
          aria-invalid={error("abnormalFlag") ? true : undefined}
          onChange={(event) => onChange({ abnormalFlag: event.target.value })}
          className={`${INPUT_CLASS} font-normal`}
        >
          <option value="">Choose…</option>
          {Object.entries(FLAG_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        {error("abnormalFlag") && <span className="mt-1 block font-normal text-red-700">{error("abnormalFlag")}</span>}
      </label>
      {text("notes", "Note", 500)}
    </>
  );
}

/** Replaces one value. The original stays in the chart, struck through. */
export function CorrectResultForm({
  order,
  orderRef,
  result,
  nowLocal,
  onSaved,
  onDirtyChange,
  onClose,
}: {
  order: LabOrderItem;
  orderRef: OrderRef;
  result: LabResultRow;
  nowLocal: string;
  onSaved: OnSaved;
  onDirtyChange: (dirty: boolean) => void;
  onClose: () => void;
}) {
  const [values, setValues] = useState<Values>({
    resultValue: result.resultValue,
    unit: result.unit ?? "",
    referenceRange: result.referenceRange ?? "",
    abnormalFlag: result.abnormalFlag,
    notes: "",
  });
  const [resultedAt, setResultedAt] = useState(nowLocal);
  const { pending, errors, save } = useLabSave(onSaved);

  return (
    <section aria-label={`Correct ${result.analyteName}`} className="rounded-md border border-teal-200 bg-teal-50/40 p-3">
      <h4 className="mb-2 text-sm font-semibold text-slate-900">
        Correct {result.analyteName}{" "}
        <span className="font-normal text-slate-600">
          (now {result.resultValue} {result.unit})
        </span>
      </h4>
      {order.status === "REVIEWED" && (
        <Notice tone="info">
          Saving reopens this reviewed order to Final Results, and a provider must sign it off again. The earlier sign-off is kept in
          the audit log.
        </Notice>
      )}
      {errors.form && <Notice tone="error">{errors.form}</Notice>}
      <fieldset disabled={pending} className="grid min-w-0 items-start gap-2 sm:grid-cols-2 lg:grid-cols-3">
        <legend className="sr-only">Corrected value</legend>
        <ValueFields
          values={values}
          error={(name) => errors[name]}
          onChange={(patch) => {
            setValues({ ...values, ...patch });
            onDirtyChange(true);
          }}
        />
        <CellInput
          label="Correction reported"
          type="datetime-local"
          value={resultedAt}
          error={errors.resultedAt}
          onChange={(event) => setResultedAt(event.target.value)}
        />
      </fieldset>
      <div className="mt-3 flex justify-end gap-2">
        <button type="button" onClick={onClose} disabled={pending} className="rounded-md px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100">
          Close
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => save(() => correctResultAction(orderRef, result.id, { ...values, resultedAt }))}
          className="rounded-md bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-60"
        >
          {pending ? "Saving…" : order.status === "REVIEWED" ? "Save Correction & Reopen" : "Save Correction"}
        </button>
      </div>
    </section>
  );
}
