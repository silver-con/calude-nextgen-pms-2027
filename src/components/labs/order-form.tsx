"use client";

import { useLayoutEffect, useState } from "react";
import { cancelOrderAction, saveOrderAction } from "@/app/(app)/patients/[patientId]/labs/actions";
import type { Option } from "@/src/lib/encounter-format";
import { formatDateTime } from "@/src/lib/clinical-format";
import { LAB_CATALOG } from "@/src/lib/lab-catalog";
import {
  type CodeSuggestion,
  fitCodes,
  type LabOrderItem,
  type OrderFormOptions,
  type OrderPayload,
  PRIORITY_LABELS,
} from "@/src/lib/lab-format";
import { ConfirmDialog } from "../billing/confirm-dialog";
import { Notice } from "../clinical/ui";
import { CellInput } from "../encounters/cell-input";
import { INPUT_CLASS } from "../form-fields";
import { Icd10Picker } from "./icd10-picker";
import { type OnSaved, useLabSave } from "./use-lab-save";

type TestRow = OrderPayload["tests"][number] & { key: string };
type FormState = Omit<OrderPayload, "tests"> & { tests: TestRow[] };

const LAB_NAMES = ["Quest Diagnostics", "Labcorp", "In-House Point of Care"];
const EMPTY_CUSTOM = { testName: "", testCode: "", cptCode: "", specimenType: "" };

function toState(order: LabOrderItem | null, options: OrderFormOptions): FormState {
  if (!order) {
    return {
      performingLabName: "",
      priority: "ROUTINE",
      orderingProviderId: options.defaultProviderId,
      locationId: options.defaultLocationId,
      encounterId: "",
      clinicalNotes: "",
      tests: [],
    };
  }
  return {
    performingLabName: order.performingLabName,
    priority: order.priority,
    orderingProviderId: order.orderingProvider.id,
    locationId: order.location.id,
    encounterId: order.encounter?.id ?? "",
    clinicalNotes: order.clinicalNotes ?? "",
    tests: order.tests.map((test) => ({
      ...test,
      key: test.id,
      cptCode: test.cptCode ?? "",
      specimenType: test.specimenType ?? "",
    })),
  };
}

const toPayload = ({ tests, ...header }: FormState): OrderPayload => ({
  ...header,
  tests: tests.map(({ id, testCode, cptCode, testName, specimenType, icd10Codes }) => ({
    id,
    testCode,
    cptCode,
    testName,
    specimenType,
    icd10Codes,
  })),
});

/** The linked visit's diagnoses, or active and chronic problems when it has none. */
function reasonsFor(encounterId: string, options: OrderFormOptions): CodeSuggestion[] {
  const visit = options.visits.find(({ id }) => id === encounterId);
  return visit && visit.diagnoses.length > 0 ? visit.diagnoses : options.problems;
}

const defaultCodes = (encounterId: string, options: OrderFormOptions) =>
  fitCodes(reasonsFor(encounterId, options).map(({ icd10Code }) => icd10Code));

const withCurrent = (options: Option[], current?: Option) =>
  current && !options.some(({ id }) => id === current.id) ? [...options, current] : options;

/** A new order, or a saved draft. */
export function OrderForm({
  patientId,
  order,
  options,
  timeZone,
  onSaved,
  onDirtyChange,
  onDiscard,
}: {
  patientId: string;
  order: LabOrderItem | null;
  options: OrderFormOptions;
  timeZone: string;
  onSaved: OnSaved;
  onDirtyChange: (dirty: boolean) => void;
  /** Closes a new order that was never saved. */
  onDiscard: () => void;
}) {
  const [form, setForm] = useState(() => toState(order, options));
  const [custom, setCustom] = useState<typeof EMPTY_CUSTOM | null>(null);
  const [customError, setCustomError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const { pending, errors, setErrors, save } = useLabSave((saved, notice) => {
    onDirtyChange(false);
    onSaved(saved, notice);
  });
  useLayoutEffect(() => () => setCancelling(false), []);

  const id = `lab-form-${order?.id ?? "new"}`;
  const listed = reasonsFor(form.encounterId, options);
  const suggestions = [...listed, ...options.problems.filter((problem) => !listed.some((code) => code.icd10Code === problem.icd10Code))];

  function set(patch: Partial<FormState>) {
    const next = { ...form, ...patch };
    setForm(next);
    onDirtyChange(JSON.stringify(toPayload(next)) !== JSON.stringify(toPayload(toState(order, options))));
    // Test errors are keyed by position, so they stop matching once rows move.
    if (patch.tests && patch.tests.length !== form.tests.length) {
      setErrors((current) =>
        Object.fromEntries(Object.entries(current).filter(([name]) => name !== "form" && !name.startsWith("tests."))),
      );
    }
  }

  function setVisit(encounterId: string) {
    // Tests whose codes nobody edited follow the newly linked visit.
    const before = defaultCodes(form.encounterId, options).join();
    const after = defaultCodes(encounterId, options);
    set({
      encounterId,
      tests: form.tests.map((test) => (test.icd10Codes.join() === before ? { ...test, icd10Codes: after } : test)),
    });
  }

  const addTest = (test: typeof EMPTY_CUSTOM) =>
    set({
      tests: [
        ...form.tests,
        { ...test, id: null, key: crypto.randomUUID(), icd10Codes: defaultCodes(form.encounterId, options) },
      ],
    });

  const setTest = (key: string, patch: Partial<TestRow>) =>
    set({ tests: form.tests.map((test) => (test.key === key ? { ...test, ...patch } : test)) });

  function addCustom() {
    if (!custom) return;
    const testName = custom.testName.trim();
    const testCode = custom.testCode.trim();
    if (!testName || !testCode) return setCustomError("Enter the test name and its code.");
    if (form.tests.some((test) => test.testCode === testCode)) return setCustomError(`${testCode} is already on this order.`);
    addTest({ ...custom, testName, testCode });
    setCustom(null);
    setCustomError(null);
  }

  function submit(place: boolean) {
    if (custom && (custom.testName.trim() || custom.testCode.trim())) {
      setCustomError("Add this test or close the box before saving.");
      return;
    }
    const draft = order && { orderId: order.id, updatedAt: order.updatedAt };
    save(() => saveOrderAction(patientId, draft, toPayload(form), place));
  }

  const field = (name: keyof FormState, label: string, control: (props: ControlProps) => React.ReactNode, className?: string) => (
    <div className={className}>
      <label htmlFor={`${id}-${name}`} className="text-xs font-medium text-slate-700">
        {label}
      </label>
      {control({
        id: `${id}-${name}`,
        value: form[name] as string,
        "aria-invalid": errors[name] ? true : undefined,
        "aria-describedby": errors[name] ? `${id}-${name}-error` : undefined,
        className: INPUT_CLASS,
        onChange: (event) => (name === "encounterId" ? setVisit(event.target.value) : set({ [name]: event.target.value })),
      })}
      {errors[name] && (
        <p id={`${id}-${name}-error`} className="mt-1 text-xs text-red-700">
          {errors[name]}
        </p>
      )}
    </div>
  );
  const choices = (items: Option[], placeholder: string) => (
    <>
      <option value="">{placeholder}</option>
      {items.map((item) => (
        <option key={item.id} value={item.id}>
          {item.name}
        </option>
      ))}
    </>
  );

  return (
    <div>
      {errors.form && <Notice tone="error">{errors.form}</Notice>}
      <fieldset disabled={pending} className="min-w-0">
        <legend className="sr-only">{order ? `Draft ${order.orderNumber}` : "New lab order"}</legend>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {field("performingLabName", "Performing lab", (props) => (
            <input {...props} list={`${id}-labs`} maxLength={200} placeholder="e.g. Quest Diagnostics" />
          ))}
          <datalist id={`${id}-labs`}>
            {LAB_NAMES.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
          {field("priority", "Priority", (props) => (
            <select {...props}>
              {Object.entries(PRIORITY_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          ))}
          {field("orderingProviderId", "Ordering provider", (props) => (
            <select {...props}>{choices(withCurrent(options.providers, order?.orderingProvider), "Choose…")}</select>
          ))}
          {field("locationId", "Facility", (props) => (
            <select {...props}>{choices(withCurrent(options.locations, order?.location), "Choose…")}</select>
          ))}
          {field(
            "encounterId",
            "Linked visit (optional)",
            (props) => (
              <select {...props}>
                <option value="">No linked visit</option>
                {options.visits.map((visit) => (
                  <option key={visit.id} value={visit.id}>
                    {formatDateTime(visit.encounterDate, timeZone).split(",")[0]} · {visit.chiefComplaint ?? "No chief complaint yet"}
                  </option>
                ))}
              </select>
            ),
            "lg:col-span-2",
          )}
          {field(
            "clinicalNotes",
            "Clinical notes for the lab",
            (props) => (
              <textarea {...props} rows={2} maxLength={1000} />
            ),
            "sm:col-span-2 lg:col-span-3",
          )}
        </div>

        <h3 className="mt-5 text-sm font-semibold text-slate-900">Tests</h3>
        <div role="group" aria-label="Quick add" className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-slate-500">Quick add</span>
          {LAB_CATALOG.map(({ chip, testCode, cptCode, testName, specimenType }) => {
            const added = form.tests.some((test) => test.testCode === testCode);
            return (
              <button
                key={testCode}
                type="button"
                disabled={added}
                title={`${testName} · CPT ${cptCode}`}
                onClick={() => addTest({ testCode, cptCode, testName, specimenType })}
                className="rounded-full border border-teal-700 px-2.5 py-1 text-xs font-medium text-teal-800 hover:bg-teal-50 disabled:border-slate-200 disabled:bg-slate-50 disabled:text-slate-500"
              >
                {added ? "✓" : "+"} {chip} <span className="font-mono font-normal">{cptCode}</span>
              </button>
            );
          })}
          {!custom && (
            <button
              type="button"
              onClick={() => setCustom(EMPTY_CUSTOM)}
              className="rounded-full border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              + Custom test
            </button>
          )}
        </div>

        {custom && (
          <div className="mt-3 rounded-md border border-slate-200 bg-slate-50 p-3">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <CellInput label="Test name" value={custom.testName} maxLength={200} onChange={(event) => setCustom({ ...custom, testName: event.target.value })} />
              <CellInput label="Test code (LOINC or lab's own)" value={custom.testCode} maxLength={20} onChange={(event) => setCustom({ ...custom, testCode: event.target.value })} />
              <CellInput label="CPT (optional)" value={custom.cptCode} maxLength={5} onChange={(event) => setCustom({ ...custom, cptCode: event.target.value })} />
              <CellInput label="Specimen (optional)" value={custom.specimenType} maxLength={100} onChange={(event) => setCustom({ ...custom, specimenType: event.target.value })} />
            </div>
            {customError && (
              <p role="alert" className="mt-2 text-xs text-red-700">
                {customError}
              </p>
            )}
            <div className="mt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setCustom(null);
                  setCustomError(null);
                }}
                className="rounded-md px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                Close
              </button>
              <button type="button" onClick={addCustom} className="rounded-md bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800">
                Add test
              </button>
            </div>
          </div>
        )}

        <ul className="mt-3 divide-y divide-slate-200 rounded-md border border-slate-200">
          {form.tests.length === 0 && <li className="px-4 py-4 text-center text-sm text-slate-500">No tests added yet.</li>}
          {form.tests.map((test, index) => (
            <li key={test.key} className="px-4 py-3">
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-sm font-semibold text-slate-900">
                  {test.testName}
                  <span className="ml-2 text-xs font-normal text-slate-500">
                    {[test.cptCode && `CPT ${test.cptCode.toUpperCase()}`, test.testCode, test.specimenType].filter(Boolean).join(" · ")}
                  </span>
                </p>
                <button
                  type="button"
                  aria-label={`Remove ${test.testName}`}
                  onClick={() => set({ tests: form.tests.filter(({ key }) => key !== test.key) })}
                  className="rounded px-2 py-0.5 text-xs font-medium text-red-700 hover:bg-red-50"
                >
                  Remove
                </button>
              </div>
              <Icd10Picker
                id={`${id}-codes-${test.key}`}
                label={test.testName}
                codes={test.icd10Codes}
                suggestions={suggestions}
                error={errors[`tests.${index}.icd10Codes`]}
                onChange={(icd10Codes) => setTest(test.key, { icd10Codes })}
              />
              {["testName", "testCode", "cptCode", "specimenType"].map((name) => {
                const error = errors[`tests.${index}.${name}`];
                return error ? (
                  <p key={name} className="mt-1 text-xs text-red-700">
                    {error} Remove the test and add it again.
                  </p>
                ) : null;
              })}
            </li>
          ))}
        </ul>
        {form.tests.length > 0 && (
          <p className="mt-2 text-xs text-slate-500">
            ICD-10 codes come from the {listed === options.problems ? "active problem list" : "linked visit"}. Remove any that don&apos;t
            justify the test.
          </p>
        )}

        <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
          <span className="mr-auto text-xs text-slate-500">Placing an order records it here. Nothing is sent to the lab.</span>
          <button
            type="button"
            onClick={() => (order ? setCancelling(true) : onDiscard())}
            className="rounded-md px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50"
          >
            {order ? "Cancel Order" : "Discard"}
          </button>
          <button
            type="button"
            onClick={() => submit(false)}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50"
          >
            Save Draft
          </button>
          <button
            type="button"
            onClick={() => submit(true)}
            className="rounded-md bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50"
          >
            {pending ? "Saving…" : "Place Order"}
          </button>
        </div>
      </fieldset>

      {order && cancelling && (
        <ConfirmDialog
          title={`Cancel ${order.orderNumber}?`}
          reasonLabel="Reason"
          confirmLabel="Cancel Order"
          onClose={() => setCancelling(false)}
          onConfirm={(reason) => {
            setCancelling(false);
            save(() => cancelOrderAction({ patientId, orderId: order.id, updatedAt: order.updatedAt }, reason));
          }}
        >
          <p>A cancelled order stays in the chart and can&apos;t be reopened. Unsaved edits are lost.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}

type ControlProps = {
  id: string;
  value: string;
  "aria-invalid"?: true;
  "aria-describedby"?: string;
  className: string;
  onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => void;
};
