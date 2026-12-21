"use client";

import { useState } from "react";
import type { ActionResult } from "@/src/lib/clinical-format";
import { formatIsoDate } from "@/src/lib/clinical-format";
import { type NurseAccess, type NurseStation, type NurseTask, PRIORITY_LABELS, TASK_TYPE_LABELS } from "@/src/lib/task-format";
import { MAX_TASK_TEXT } from "@/src/lib/task-input";
import { Badge, InlineForm } from "../clinical/ui";
import { StatusPill } from "../schedule/status-pill";
import { PatientLink } from "./patient-link";
import { TextArea } from "./text-area";

/** "6 min ago". `now` is the server's time when the queue was loaded. */
function ago(from: string, now: string): string {
  const minutes = Math.max(0, Math.round((Date.parse(now) - Date.parse(from)) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 48 * 60) return `${Math.floor(minutes / 60)} hr ago`;
  return `${Math.floor(minutes / (24 * 60))} days ago`;
}

export function ProcedureQueue({
  tasks,
  now,
  access,
  onComplete,
  onSaved,
}: {
  /** STAT first. */
  tasks: NurseTask[];
  now: string;
  access: NurseAccess;
  onComplete: (taskId: string, formData: FormData) => Promise<ActionResult<NurseStation>>;
  onSaved: (station: NurseStation, notice?: string) => void;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const waiting = tasks.length > 0;
  return (
    <section
      aria-labelledby="procedures-title"
      className={`mt-5 rounded-lg border bg-white ${waiting ? "border-2 border-red-600" : "border-slate-200"}`}
    >
      <header
        className={`flex items-center gap-3 px-5 py-3 ${waiting ? "bg-red-700 text-white" : "border-b border-slate-100 text-slate-900"}`}
      >
        <h2 id="procedures-title" className="font-semibold">
          Procedures Needed
        </h2>
        <span
          role="status"
          aria-label={`${tasks.length} open`}
          className={`rounded-full px-2 py-0.5 text-xs font-bold ${waiting ? "bg-white text-red-700" : "bg-slate-100 text-slate-600"}`}
        >
          {tasks.length}
        </span>
      </header>
      {!waiting ? (
        <p className="px-5 py-4 text-sm text-slate-500">No procedures or tasks are waiting.</p>
      ) : (
        <ul className="divide-y divide-slate-200">
          {tasks.map((task) => (
            <li key={task.id} className={`px-5 py-4 ${task.priority === "STAT" ? "bg-red-50" : ""}`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge className={task.priority === "STAT" ? "bg-red-700 font-bold text-white" : "bg-slate-200 text-slate-800"}>
                      {PRIORITY_LABELS[task.priority]}
                    </Badge>
                    <span className="font-semibold text-slate-900">{task.title}</span>
                    <span className="text-xs text-slate-600">{TASK_TYPE_LABELS[task.taskType]}</span>
                    {task.otherDay && (
                      <Badge className="bg-amber-100 text-amber-900">Visit from {formatIsoDate(task.otherDay)}</Badge>
                    )}
                  </div>
                  <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                    <PatientLink patient={task.patient} canOpen={access.canOpenChart} />
                    <span className="font-mono text-xs text-slate-500">{task.patient.mrn}</span>
                    <span className="font-semibold text-slate-900">{task.visit?.roomNumber ?? "No room"}</span>
                    {task.visit && <StatusPill status={task.visit.status} />}
                  </p>
                  <p className="mt-1 text-xs text-slate-600">
                    Ordered by {task.orderedBy}, {ago(task.orderedAt, now)}
                    {task.assignedTo && ` · for ${task.assignedTo}`}
                  </p>
                  {task.instructions && (
                    <p className="mt-2 border-l-2 border-red-300 pl-3 text-sm break-words whitespace-pre-wrap text-slate-900">
                      {task.instructions}
                    </p>
                  )}
                </div>
                {access.canComplete && openId !== task.id && (
                  <button
                    type="button"
                    onClick={() => setOpenId(task.id)}
                    className="rounded-md bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800"
                  >
                    Complete Procedure
                  </button>
                )}
              </div>
              {openId === task.id && (
                <div className="mt-3 -mb-4">
                  <InlineForm
                    id={`complete-${task.id}`}
                    title={`Complete ${task.title}`}
                    submitLabel="Save & Complete"
                    action={(formData) => onComplete(task.id, formData)}
                    onSaved={(data, notice) => {
                      setOpenId(null);
                      onSaved(data, notice);
                    }}
                    onCancel={() => setOpenId(null)}
                  >
                    {(field) => (
                      <TextArea
                        {...field}
                        name="completionNotes"
                        label="Completion notes"
                        hint="What was done and how the patient did. The provider sees this in the SOAP note. It can't be changed later."
                        required
                        maxLength={MAX_TASK_TEXT}
                      />
                    )}
                  </InlineForm>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
