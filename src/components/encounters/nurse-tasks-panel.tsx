"use client";

import { useLayoutEffect, useState, useTransition } from "react";
import { cancelTaskAction, orderTaskAction } from "@/app/(app)/patients/[patientId]/encounters/actions";
import { type ActionResult, formatDateTime } from "@/src/lib/clinical-format";
import {
  isOpenTask,
  type NoteTasks,
  PRIORITY_LABELS,
  TASK_STATUS_CLASS,
  TASK_STATUS_LABELS,
  TASK_TYPE_LABELS,
  type TaskItem,
} from "@/src/lib/task-format";
import { MAX_TASK_TEXT, MAX_TASK_TITLE } from "@/src/lib/task-input";
import { AddButton, Badge, ClinicalCard, EmptyState, InlineForm, Input, Notice, Select, SmallButton } from "../clinical/ui";
import { TextArea } from "../nurse/text-area";
import { StatusPill } from "../schedule/status-pill";

export const NURSE_TASKS_ID = "nurse-tasks";

/**
 * Tasks ordered from this note and the nurse's answers. Saved on their own, so
 * unsaved note text is never touched. Read-only without `onChange`.
 */
export function NurseTasksPanel({
  patientId,
  encounterId,
  data,
  timeZone,
  onChange,
}: {
  patientId: string;
  encounterId: string;
  data: NoteTasks;
  timeZone: string;
  onChange?: (data: NoteTasks) => void;
}) {
  const { tasks, visit } = data;
  const [ordering, setOrdering] = useState(false);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "error" | "info"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  useLayoutEffect(
    () => () => {
      setOrdering(false);
      setCancellingId(null);
    },
    [],
  );

  function saved(fresh: NoteTasks, notice?: string) {
    onChange?.(fresh);
    setOrdering(false);
    setCancellingId(null);
    setMessage(notice ? { tone: "info", text: notice } : null);
  }

  function cancel(taskId: string) {
    startTransition(async () => {
      let result: ActionResult<NoteTasks>;
      try {
        result = await cancelTaskAction(patientId, encounterId, taskId);
      } catch {
        result = { ok: false, errors: { form: "Couldn't reach the server. Check your connection and try again." } };
      }
      if (result.ok) saved(result.data, result.notice);
      else setMessage({ tone: "error", text: result.errors.form });
    });
  }

  return (
    <div id={NURSE_TASKS_ID} className="scroll-mt-84">
      <ClinicalCard
        title="Nurse Tasks & Procedures"
        subtitle={onChange ? "Sent to the Nurse Station. The nurse's notes appear here." : undefined}
        action={
          <span className="flex items-center gap-2">
            {visit && onChange && <StatusPill status={visit.status} />}
            {onChange && !ordering && (
              <AddButton
                onClick={() => {
                  setMessage(null);
                  setOrdering(true);
                }}
              >
                Order Nurse Task / Procedure
              </AddButton>
            )}
          </span>
        }
      >
        {message && <Notice tone={message.tone}>{message.text}</Notice>}
        {ordering && onChange && (
          <InlineForm
            id={`task-${encounterId}`}
            title="Order a nurse task or procedure"
            submitLabel="Order Task"
            action={(formData) => orderTaskAction(patientId, encounterId, formData)}
            onSaved={saved}
            onCancel={() => setOrdering(false)}
          >
            {(field) => (
              <div className="grid gap-3 sm:grid-cols-2">
                <Select {...field} name="taskType" label="Type" options={TASK_TYPE_LABELS} defaultValue="PROCEDURE" required />
                <Select {...field} name="priority" label="Priority" options={PRIORITY_LABELS} defaultValue="ROUTINE" required />
                <Input
                  {...field}
                  name="title"
                  label="Title"
                  placeholder="12-Lead EKG"
                  maxLength={MAX_TASK_TITLE}
                  required
                  className="sm:col-span-2"
                />
                <TextArea
                  {...field}
                  name="instructions"
                  label="Instructions"
                  maxLength={MAX_TASK_TEXT}
                  className="sm:col-span-2"
                />
                {visit?.canSend ? (
                  <label className="flex items-start gap-2 text-sm text-slate-800 sm:col-span-2">
                    <input
                      type="checkbox"
                      name="sendToNurse"
                      defaultChecked={field.values.title === undefined || field.values.sendToNurse === "on"}
                      className="mt-0.5 size-4 accent-teal-700"
                    />
                    <span>
                      Send to Nurse for Procedure
                      <span className="block text-xs text-slate-600">
                        Moves the visit{visit.roomNumber && ` in ${visit.roomNumber}`} to Needs Procedure.
                      </span>
                    </span>
                  </label>
                ) : (
                  <p className="text-xs text-slate-600 sm:col-span-2">
                    {visit?.status === "NEEDS_PROCEDURE"
                      ? "The patient is already waiting for the nurse."
                      : "The nurse will see this task, but the visit's status won't change, because the patient isn't in a room."}
                  </p>
                )}
              </div>
            )}
          </InlineForm>
        )}
        {tasks.length === 0 ? (
          !ordering && <EmptyState>No nurse tasks on this visit.</EmptyState>
        ) : (
          <ul className="-my-3 divide-y divide-slate-100">
            {tasks.map((task) => (
              <TaskRow key={task.id} task={task} timeZone={timeZone}>
                {onChange &&
                  isOpenTask(task) &&
                  (cancellingId === task.id ? (
                    <span className="flex flex-wrap items-center gap-1.5 text-xs text-slate-800">
                      Cancel this task?
                      <SmallButton tone="danger" disabled={pending} onClick={() => cancel(task.id)}>
                        Yes, cancel task
                      </SmallButton>
                      <SmallButton disabled={pending} onClick={() => setCancellingId(null)}>
                        Keep
                      </SmallButton>
                    </span>
                  ) : (
                    <SmallButton tone="danger" disabled={pending} onClick={() => setCancellingId(task.id)}>
                      Cancel task
                    </SmallButton>
                  ))}
              </TaskRow>
            ))}
          </ul>
        )}
      </ClinicalCard>
    </div>
  );
}

function TaskRow({ task, timeZone, children }: { task: TaskItem; timeZone: string; children: React.ReactNode }) {
  return (
    <li className="py-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Badge className={TASK_STATUS_CLASS[task.status]}>{TASK_STATUS_LABELS[task.status]}</Badge>
        {task.priority === "STAT" && <Badge className="bg-red-700 font-bold text-white">STAT</Badge>}
        <span className={`font-semibold ${task.status === "CANCELLED" ? "text-slate-500 line-through" : "text-slate-900"}`}>
          {task.title}
        </span>
        <span className="text-xs text-slate-600">{TASK_TYPE_LABELS[task.taskType]}</span>
        <span className="ml-auto">{children}</span>
      </div>
      <p className="mt-1 text-xs text-slate-600">
        Ordered by {task.orderedBy}, {formatDateTime(task.orderedAt, timeZone)}
      </p>
      {task.instructions && (
        <p className="mt-1 break-words whitespace-pre-wrap text-slate-700">{task.instructions}</p>
      )}
      {task.completedAt && (
        <div className="mt-2 border-l-2 border-emerald-500 pl-3">
          <p className="text-xs font-medium text-emerald-800">
            Completed by {task.completedBy}, {formatDateTime(task.completedAt, timeZone)}
          </p>
          <p className="break-words whitespace-pre-wrap text-slate-900">{task.completionNotes}</p>
        </div>
      )}
    </li>
  );
}
