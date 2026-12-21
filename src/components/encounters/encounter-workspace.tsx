"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  loadNoteTasksAction,
  saveDraftAction,
  signEncounterAction,
} from "@/app/(app)/patients/[patientId]/encounters/actions";
import type { ActionResult, ClinicalErrors } from "@/src/lib/clinical-format";
import {
  type EncounterDetail,
  missingToSign,
  type Option,
  VISIT_TYPE_LABELS,
} from "@/src/lib/encounter-format";
import { isOpenTask, type NoteTasks } from "@/src/lib/task-format";
import { ClinicalCard, Notice } from "../clinical/ui";
import { INPUT_CLASS } from "../form-fields";
import { useAutoRefresh } from "../use-auto-refresh";
import { Amendments } from "./amendments";
import { DiagnosisTable } from "./diagnosis-table";
import { type DiagnosisRow, type DraftState, toDraftState, toPayload } from "./draft-state";
import { NURSE_TASKS_ID, NurseTasksPanel } from "./nurse-tasks-panel";
import { ProcedureTable } from "./procedure-table";
import { SignDialog } from "./sign-dialog";
import { SignLockBanner } from "./sign-lock-banner";
import { SignedNote } from "./signed-note";
import { SoapSections } from "./soap-sections";
import { StatusBadge } from "./status-badge";

type Message = { tone: "error" | "info"; text: string } | null;

type Props = {
  patientId: string;
  initial: EncounterDetail;
  initialTasks: NoteTasks;
  canEdit: boolean;
  canSign: boolean;
  currentUser: Option;
  providers: Option[];
  locations: Option[];
  timeZone: string;
  /** Read-only vitals, allergies and medications. */
  context: React.ReactNode;
};

/**
 * One visit: the draft editor, or the locked note with its amendments. Saves
 * return the fresh note, so nothing here reloads the page (a reload would
 * record a second VIEW in the audit log).
 */
export function EncounterWorkspace({ initial, initialTasks, context, ...props }: Props) {
  const [encounter, setEncounter] = useState(initial);
  const [message, setMessage] = useState<Message>(null);
  const [contextOpen, setContextOpen] = useState(false);
  useLayoutEffect(() => () => setContextOpen(false), []);

  const [tasks, setTasks] = useState(initialTasks);
  // Counts task saves, so an update asked for before one can't undo it on screen.
  const taskSaves = useRef(0);

  const isDraft = encounter.status === "DRAFT";
  /** Brings in the nurse's notes without touching the draft. */
  async function refreshTasks() {
    const asked = taskSaves.current;
    const result = await loadNoteTasksAction(props.patientId, encounter.id).catch(() => null);
    if (result?.ok && taskSaves.current === asked) setTasks(result.data);
  }
  useAutoRefresh(refreshTasks, isDraft && props.canEdit);
  function onSaved(saved: EncounterDetail, notice?: string) {
    setEncounter(saved);
    setMessage(notice ? { tone: "info", text: notice } : null);
  }

  return (
    <div className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_17rem]">
      <div className="min-w-0 space-y-5">
        <button
          type="button"
          onClick={() => setContextOpen(true)}
          className="w-full rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 lg:hidden"
        >
          Vitals, allergies and medications
        </button>
        {!isDraft && message && <Notice tone={message.tone}>{message.text}</Notice>}
        {isDraft ? (
          <DraftEditor
            {...props}
            encounter={encounter}
            message={message}
            setMessage={setMessage}
            onSaved={onSaved}
            tasks={tasks}
            onTasksChange={(fresh) => {
              taskSaves.current += 1;
              setTasks(fresh);
            }}
            onSignRefused={refreshTasks}
          />
        ) : (
          <>
            <div className="flex justify-end">
              {/* No prefetch: opening the summary is an audited EXPORT. */}
              <Link
                href={`/patients/${props.patientId}/encounters/${encounter.id}/print`}
                prefetch={false}
                className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
              >
                Print Visit Summary
              </Link>
            </div>
            <SignedNote encounter={encounter} timeZone={props.timeZone} />
            {tasks.tasks.length > 0 && (
              <NurseTasksPanel
                patientId={props.patientId}
                encounterId={encounter.id}
                data={tasks}
                timeZone={props.timeZone}
              />
            )}
            <Amendments
              patientId={props.patientId}
              encounter={encounter}
              canEdit={props.canEdit}
              timeZone={props.timeZone}
              onSaved={onSaved}
            />
          </>
        )}
      </div>

      {contextOpen && (
        <div aria-hidden className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden" onClick={() => setContextOpen(false)} />
      )}
      <aside
        aria-label="Clinical context"
        className={`overflow-y-auto border-slate-200 bg-white p-5 max-lg:fixed max-lg:inset-y-0 max-lg:right-0 max-lg:z-40 max-lg:w-80 max-lg:max-w-[85vw] max-lg:border-l max-lg:shadow-xl lg:sticky lg:top-60 lg:max-h-[calc(100vh-16rem)] lg:rounded-lg lg:border ${
          contextOpen ? "" : "max-lg:hidden"
        }`}
      >
        <div className="mb-4 flex items-start justify-between gap-2">
          <div>
            <h2 className="font-semibold text-slate-900">Clinical context</h2>
            <p className="text-xs text-slate-500">Read-only, from the Clinical Profile</p>
          </div>
          <button
            type="button"
            onClick={() => setContextOpen(false)}
            className="rounded px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 lg:hidden"
          >
            Close
          </button>
        </div>
        {context}
      </aside>
    </div>
  );
}

/** Asks before a link or tab close would drop unsaved edits. */
function useLeaveWarning(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const beforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!link || link.getAttribute("target") === "_blank") return;
      if (!window.confirm("This note has unsaved changes. Leave without saving?")) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", beforeUnload);
    // Capture runs before the link's own handler.
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [active]);
}

function DraftEditor({
  patientId,
  encounter,
  canSign,
  currentUser,
  providers,
  locations,
  timeZone,
  message,
  setMessage,
  onSaved,
  tasks,
  onTasksChange,
  onSignRefused,
}: Omit<Props, "initial" | "initialTasks" | "context" | "canEdit"> & {
  encounter: EncounterDetail;
  message: Message;
  setMessage: (message: Message) => void;
  onSaved: (encounter: EncounterDetail, notice?: string) => void;
  tasks: NoteTasks;
  onTasksChange: (tasks: NoteTasks) => void;
  onSignRefused: () => void;
}) {
  const [draft, setDraft] = useState(() => toDraftState(encounter, timeZone));
  const [errors, setErrors] = useState<ClinicalErrors>({});
  const [signing, setSigning] = useState(false);
  const [pending, startTransition] = useTransition();
  useLayoutEffect(() => () => setSigning(false), []);

  const savedPayload = useMemo(() => JSON.stringify(toPayload(toDraftState(encounter, timeZone))), [encounter, timeZone]);
  const dirty = JSON.stringify(toPayload(draft)) !== savedPayload;
  useLeaveWarning(dirty);

  const set = (patch: Partial<DraftState>) => {
    setDraft((current) => ({ ...current, ...patch }));
    // Row errors are keyed by position, so they stop matching once rows move.
    const moved = (["diagnoses", "procedures"] as const).filter((list) => {
      const keys = (rows: { key: string }[]) => rows.map(({ key }) => key).join();
      return patch[list] !== undefined && keys(patch[list]) !== keys(draft[list]);
    });
    if (moved.length > 0) {
      setErrors((current) =>
        Object.fromEntries(Object.entries(current).filter(([name]) => !moved.some((list) => name.startsWith(`${list}.`)))),
      );
    }
    if (message?.tone === "info") setMessage(null);
  };

  function setDiagnoses(diagnoses: DiagnosisRow[]) {
    // A removed diagnosis is also removed from every procedure's pointers.
    const keys = new Set(diagnoses.map(({ key }) => key));
    set({
      diagnoses,
      procedures: draft.procedures.map((row) => ({ ...row, pointers: row.pointers.filter((key) => keys.has(key)) })),
    });
  }

  function submit(action: typeof saveDraftAction) {
    startTransition(async () => {
      let result: ActionResult<EncounterDetail>;
      try {
        result = await action(patientId, encounter.id, toPayload(draft), encounter.updatedAt);
      } catch {
        result = { ok: false, errors: { form: "Couldn't reach the server. Check your connection and try again." } };
      }
      setSigning(false);
      if (result.ok) {
        setErrors({});
        setDraft(toDraftState(result.data, timeZone));
        onSaved(result.data, result.notice);
      } else {
        setErrors(result.errors);
        // A task may have been ordered elsewhere since the last update.
        if (action === signEncounterAction) onSignRefused();
        setMessage({ tone: "error", text: result.errors.form ?? "Couldn't save the note." });
      }
    });
  }

  const id = `note-${encounter.id}`;
  const openTasks = tasks.tasks.filter(isOpenTask);
  const provider = providers.find((option) => option.id === draft.providerId);

  return (
    <>
      <fieldset disabled={pending} className="min-w-0 space-y-5">
        <legend className="sr-only">Draft SOAP note</legend>
        <ClinicalCard title="Visit" action={<StatusBadge status="DRAFT" />}>
          <div className="grid gap-3 sm:grid-cols-2">
            <HeaderField id={`${id}-date`} label="Date and time" error={errors.encounterDate}>
              <input
                id={`${id}-date`}
                type="datetime-local"
                value={draft.encounterDate}
                onChange={(event) => set({ encounterDate: event.target.value })}
                aria-invalid={errors.encounterDate ? true : undefined}
                className={INPUT_CLASS}
              />
            </HeaderField>
            <HeaderSelect
              id={`${id}-location`}
              label="Facility"
              value={draft.locationId}
              options={locations.map((option) => [option.id, option.name])}
              error={errors.locationId}
              onChange={(locationId) => set({ locationId })}
            />
            <HeaderSelect
              id={`${id}-provider`}
              label="Provider"
              value={draft.providerId}
              options={providers.map((option) => [option.id, option.name])}
              error={errors.providerId}
              onChange={(providerId) => set({ providerId })}
            />
            <HeaderSelect
              id={`${id}-type`}
              label="Visit type"
              value={draft.visitType}
              options={Object.entries(VISIT_TYPE_LABELS)}
              error={errors.visitType}
              onChange={(visitType) => set({ visitType })}
            />
            <HeaderField id={`${id}-cc`} label="Chief complaint" error={errors.chiefComplaint} className="sm:col-span-2">
              <input
                id={`${id}-cc`}
                value={draft.chiefComplaint}
                maxLength={500}
                onChange={(event) => set({ chiefComplaint: event.target.value })}
                aria-invalid={errors.chiefComplaint ? true : undefined}
                className={INPUT_CLASS}
              />
            </HeaderField>
          </div>
        </ClinicalCard>
        <SoapSections idPrefix={id} values={draft} errors={errors} onChange={(field, value) => set({ [field]: value })} />
        <DiagnosisTable rows={draft.diagnoses} errors={errors} onChange={setDiagnoses} />
        <ProcedureTable
          rows={draft.procedures}
          diagnoses={draft.diagnoses}
          errors={errors}
          onChange={(procedures) => set({ procedures })}
        />
      </fieldset>

      <NurseTasksPanel
        patientId={patientId}
        encounterId={encounter.id}
        data={tasks}
        timeZone={timeZone}
        onChange={onTasksChange}
      />

      <div className="sticky bottom-0 z-10 rounded-t-lg border border-slate-200 bg-white px-5 py-3 shadow-[0_-4px_12px_rgb(15_23_42/0.06)]">
        {message && <Notice tone={message.tone}>{message.text}</Notice>}
        {openTasks.length > 0 && (
          <SignLockBanner
            tasks={openTasks}
            onShow={() => document.getElementById(NURSE_TASKS_ID)?.scrollIntoView({ block: "start" })}
          />
        )}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p role="status" className={`text-sm ${dirty ? "font-medium text-amber-800" : "text-slate-500"}`}>
            {pending ? "Saving…" : dirty ? "Unsaved changes" : "All changes saved"}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {!canSign && <span className="text-xs text-slate-600">Only an authorized signer can sign.</span>}
            <button
              type="button"
              disabled={pending || !dirty}
              onClick={() => submit(saveDraftAction)}
              className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50"
            >
              Save Draft
            </button>
            <button
              type="button"
              disabled={pending || !canSign || openTasks.length > 0}
              onClick={() => setSigning(true)}
              className="rounded-md bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50"
            >
              Sign &amp; Close Note
            </button>
          </div>
        </div>
      </div>

      {signing && openTasks.length === 0 && (
        <SignDialog
          missing={missingToSign(draft)}
          problems={draft.diagnoses.filter((row) => row.addToProblemList).map((row) => row.icd10Code)}
          signer={currentUser.name}
          otherProvider={draft.providerId === currentUser.id ? null : (provider?.name ?? null)}
          pending={pending}
          onConfirm={() => submit(signEncounterAction)}
          onClose={() => setSigning(false)}
        />
      )}
    </>
  );
}

function HeaderField({
  id,
  label,
  error,
  className,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={className}>
      <label htmlFor={id} className="text-xs font-medium text-slate-700">
        {label}
      </label>
      {children}
      {error && <p className="mt-1 text-xs text-red-700">{error}</p>}
    </div>
  );
}

function HeaderSelect({
  id,
  label,
  value,
  options,
  error,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  options: [string, string][];
  error?: string;
  onChange: (value: string) => void;
}) {
  return (
    <HeaderField id={id} label={label} error={error}>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={error ? true : undefined}
        className={INPUT_CLASS}
      >
        {options.map(([optionValue, text]) => (
          <option key={optionValue} value={optionValue}>
            {text}
          </option>
        ))}
      </select>
    </HeaderField>
  );
}
