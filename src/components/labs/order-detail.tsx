"use client";

import Link from "next/link";
import { useLayoutEffect, useState } from "react";
import {
  cancelOrderAction,
  markCollectedAction,
  markFinalAction,
  type OrderRef,
  updateCodesAction,
} from "@/app/(app)/patients/[patientId]/labs/actions";
import { formatDateTime } from "@/src/lib/clinical-format";
import {
  canCancel,
  canCollect,
  canCorrect,
  canEditCodes,
  canRecordResults,
  type CodeSuggestion,
  currentResults,
  type LabOrderItem,
  type LabTestItem,
} from "@/src/lib/lab-format";
import { ConfirmDialog } from "../billing/confirm-dialog";
import { EmptyState, Notice, SmallButton } from "../clinical/ui";
import { CellInput } from "../encounters/cell-input";
import { Icd10Picker } from "./icd10-picker";
import { CorrectResultForm, RecordResultsForm } from "./result-form";
import { ResultsTable } from "./results-table";
import { ReviewBox } from "./review-box";
import { type OnSaved, useLabSave } from "./use-lab-save";

/** One form is open at a time, so a save never makes another open form stale. */
type OpenForm = { kind: "collect" | "results" } | { kind: "codes" | "correct"; id: string } | null;

/** A placed order: its steps, ordered tests, results and sign-off. */
export function OrderDetail({
  patientId,
  order,
  canEdit,
  canSign,
  suggestions,
  timeZone,
  nowLocal,
  onSaved,
  onDirtyChange,
}: {
  patientId: string;
  order: LabOrderItem;
  canEdit: boolean;
  canSign: boolean;
  suggestions: CodeSuggestion[];
  timeZone: string;
  /** Reads the clinic's current time, YYYY-MM-DDTHH:mm. */
  nowLocal: () => string;
  onSaved: OnSaved;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const [form, setForm] = useState<OpenForm>(null);
  const [cancelling, setCancelling] = useState(false);
  const saved: OnSaved = (next, notice) => {
    close();
    onSaved(next, notice);
  };
  const { pending, errors, setErrors, save } = useLabSave(saved);
  useLayoutEffect(() => () => setCancelling(false), []);

  function open(next: OpenForm) {
    setErrors({});
    setForm(next);
  }
  function close() {
    setForm(null);
    onDirtyChange(false);
  }

  const orderRef: OrderRef = { patientId, orderId: order.id, updatedAt: order.updatedAt };
  const results = currentResults(order.results);
  const { status } = order;
  const unlinked = results.filter(({ labOrderTestId }) => !order.tests.some(({ id }) => id === labOrderTestId));
  const time = (iso: string | null) => (iso ? formatDateTime(iso, timeZone) : null);
  const correct =
    canEdit && canCorrect(status) && form === null ? ({ id }: { id: string }) => open({ kind: "correct", id }) : undefined;
  const correctingId = form?.kind === "correct" ? form.id : null;
  const correcting = results.find(({ id }) => id === correctingId);

  const table = (label: string, rows: typeof results) => (
    <ResultsTable
      label={label}
      results={rows}
      timeZone={timeZone}
      onCorrect={correct}
      correctingId={correctingId}
      correctionForm={
        correcting && (
          <CorrectResultForm
            order={order}
            orderRef={orderRef}
            result={correcting}
            nowLocal={nowLocal()}
            onSaved={saved}
            onDirtyChange={onDirtyChange}
            onClose={close}
          />
        )
      }
    />
  );

  const facts: [string, React.ReactNode][] = [
    ["Ordering provider", order.orderingProvider.name],
    ["Facility", order.location.name],
    ["Entered by", order.createdBy],
    ["Ordered", time(order.orderedAt)],
    ["Collected", time(order.collectedAt)],
    ["Last result reported", time(order.results.map(({ resultedAt }) => resultedAt).sort().at(-1) ?? null)],
    [
      "Linked visit",
      order.encounter &&
        (canEdit || order.encounter.status !== "DRAFT" ? (
          // No prefetch: opening a note is an audited VIEW.
          <Link
            href={`/patients/${patientId}/encounters/${order.encounter.id}`}
            prefetch={false}
            className="font-medium text-teal-700 hover:underline"
          >
            {time(order.encounter.encounterDate)}
          </Link>
        ) : (
          time(order.encounter.encounterDate)
        )),
    ],
  ];

  return (
    <div>
      {status === "CANCELLED" && (
        <p className="mb-4 rounded-md border border-slate-200 bg-slate-100 px-4 py-2 text-sm text-slate-800">
          <span className="font-semibold">Cancelled.</span> {order.cancellationReason}
        </p>
      )}
      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-slate-500">{label}</dt>
            <dd className="text-slate-900">{value ?? "—"}</dd>
          </div>
        ))}
      </dl>
      {order.clinicalNotes && (
        <p className="mt-3 text-sm whitespace-pre-wrap text-slate-700">
          <span className="font-medium text-slate-900">Clinical notes: </span>
          {order.clinicalNotes}
        </p>
      )}

      {canEdit && form === null && (
        <div className="mt-4 flex flex-wrap gap-2">
          {canCollect(status) && (
            <StepButton disabled={pending} onClick={() => open({ kind: "collect" })}>
              Mark Specimen Collected
            </StepButton>
          )}
          {canRecordResults(status) && (
            <StepButton primary disabled={pending} onClick={() => open({ kind: "results" })}>
              {results.length > 0 ? "Record More Results" : "Record Results"}
            </StepButton>
          )}
          {status === "PARTIAL_RESULTS" && (
            <StepButton disabled={pending} onClick={() => save(() => markFinalAction(orderRef))}>
              Mark Results Final
            </StepButton>
          )}
          {canCancel(status) && results.length === 0 && (
            <StepButton danger disabled={pending} onClick={() => setCancelling(true)}>
              Cancel Order
            </StepButton>
          )}
        </div>
      )}
      {errors.form && form?.kind !== "codes" && (
        <div className="mt-3">
          <Notice tone="error">{errors.form}</Notice>
        </div>
      )}
      {form?.kind === "collect" && (
        <CollectForm
          nowLocal={nowLocal()}
          pending={pending}
          error={errors.collectedAt}
          onSave={(collectedAt) => save(() => markCollectedAction(orderRef, collectedAt))}
          onClose={close}
        />
      )}
      {form?.kind === "results" && (
        <RecordResultsForm
          order={order}
          orderRef={orderRef}
          nowLocal={nowLocal()}
          onSaved={saved}
          onDirtyChange={onDirtyChange}
          onClose={close}
        />
      )}

      {order.tests.map((test) => {
        const rows = results.filter(({ labOrderTestId }) => labOrderTestId === test.id);
        return (
          <section key={test.id} aria-label={test.testName} className="mt-5">
            <h3 className="text-sm font-semibold text-slate-900">
              {test.testName}
              <span className="ml-2 text-xs font-normal text-slate-500">
                {[test.cptCode && `CPT ${test.cptCode}`, test.testCode, test.specimenType].filter(Boolean).join(" · ")}
              </span>
            </h3>
            {form?.kind === "codes" && form.id === test.id ? (
              <CodesForm
                test={test}
                suggestions={suggestions}
                pending={pending}
                error={errors.form}
                onDirty={() => onDirtyChange(true)}
                onSave={(codes) => save(() => updateCodesAction(orderRef, test.id, codes))}
                onClose={close}
              />
            ) : (
              <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                <span className="text-slate-500">ICD-10</span>
                {test.icd10Codes.map((code) => (
                  <span key={code} className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-slate-800">
                    {code}
                  </span>
                ))}
                {canEdit && canEditCodes(status) && form === null && (
                  <SmallButton disabled={pending} onClick={() => open({ kind: "codes", id: test.id })}>
                    Edit codes<span className="sr-only"> for {test.testName}</span>
                  </SmallButton>
                )}
              </p>
            )}
            {rows.length > 0 ? (
              table(test.testName, rows)
            ) : (
              status !== "CANCELLED" && (
                <div className="mt-2">
                  <EmptyState>No results yet.</EmptyState>
                </div>
              )
            )}
          </section>
        );
      })}
      {unlinked.length > 0 && (
        <section aria-label="Other results" className="mt-5">
          <h3 className="text-sm font-semibold text-slate-900">Other results</h3>
          {table("Other", unlinked)}
        </section>
      )}

      <ReviewBox
        order={order}
        orderRef={orderRef}
        canSign={canSign}
        busy={form !== null}
        timeZone={timeZone}
        onSaved={saved}
        onDirtyChange={onDirtyChange}
      />

      {cancelling && (
        <ConfirmDialog
          title={`Cancel ${order.orderNumber}?`}
          reasonLabel="Reason"
          confirmLabel="Cancel Order"
          onClose={() => setCancelling(false)}
          onConfirm={(reason) => {
            setCancelling(false);
            save(() => cancelOrderAction(orderRef, reason));
          }}
        >
          <p>A cancelled order stays in the chart and can&apos;t be reopened. Tell the lab yourself if it already has the order.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}

function StepButton({
  primary,
  danger,
  ...props
}: { primary?: boolean; danger?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const tone = primary
    ? "bg-teal-700 text-white hover:bg-teal-800"
    : danger
      ? "border border-red-200 text-red-700 hover:bg-red-50"
      : "border border-slate-300 text-slate-800 hover:bg-slate-50";
  return <button type="button" className={`rounded-md px-3 py-1.5 text-sm font-medium disabled:opacity-50 ${tone}`} {...props} />;
}

function FormButtons({ label, pending, onSave, onClose }: { label: string; pending: boolean; onSave: () => void; onClose: () => void }) {
  return (
    <div className="flex gap-2">
      <button
        type="button"
        disabled={pending}
        onClick={onSave}
        className="rounded-md bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-60"
      >
        {pending ? "Saving…" : label}
      </button>
      <button type="button" disabled={pending} onClick={onClose} className="rounded-md px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100">
        Close
      </button>
    </div>
  );
}

function CollectForm({
  nowLocal,
  pending,
  error,
  onSave,
  onClose,
}: {
  nowLocal: string;
  pending: boolean;
  error?: string;
  onSave: (collectedAt: string) => void;
  onClose: () => void;
}) {
  const [collectedAt, setCollectedAt] = useState(nowLocal);
  return (
    <div className="mt-4 flex flex-wrap items-end gap-3 rounded-md border border-teal-200 bg-teal-50/40 p-3">
      <CellInput label="Specimen collected at" type="datetime-local" value={collectedAt} error={error} onChange={(event) => setCollectedAt(event.target.value)} />
      <FormButtons label="Mark Collected" pending={pending} onSave={() => onSave(collectedAt)} onClose={onClose} />
    </div>
  );
}

function CodesForm({
  test,
  suggestions,
  pending,
  error,
  onDirty,
  onSave,
  onClose,
}: {
  test: LabTestItem;
  suggestions: CodeSuggestion[];
  pending: boolean;
  error?: string;
  onDirty: () => void;
  onSave: (codes: string[]) => void;
  onClose: () => void;
}) {
  const [codes, setCodes] = useState(test.icd10Codes);
  return (
    <div className="mt-2 space-y-3 rounded-md border border-teal-200 bg-teal-50/40 p-3">
      <Icd10Picker
        id={`codes-${test.id}`}
        label={test.testName}
        codes={codes}
        suggestions={suggestions}
        error={error}
        onChange={(next) => {
          setCodes(next);
          onDirty();
        }}
      />
      <FormButtons label="Save Codes" pending={pending} onSave={() => onSave(codes)} onClose={onClose} />
    </div>
  );
}
