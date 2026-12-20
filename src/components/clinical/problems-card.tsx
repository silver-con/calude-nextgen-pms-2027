"use client";

import { useState } from "react";
import { addProblemAction, setProblemStatusAction } from "@/app/(app)/patients/[patientId]/clinical/actions";
import {
  formatIsoDate,
  PROBLEM_STATUS_CLASS,
  PROBLEM_STATUS_LABELS,
  type ProblemItem,
} from "@/src/lib/clinical-format";
import { INPUT_CLASS } from "../form-fields";
import { useClinicalProfile } from "./clinical-profile-provider";
import { AddButton, Badge, ClinicalCard, EmptyState, Folded, InlineForm, Input, Notice, Select, SmallButton, useClinicalChange } from "./ui";

const STATUS_ORDER = { CHRONIC: 0, ACTIVE: 1, RULE_OUT: 2, RESOLVED: 3 } as const;

export function ProblemsCard({ patientId, canEdit, today }: { patientId: string; canEdit: boolean; today: string }) {
  const { profile, update } = useClinicalProfile();
  const [adding, setAdding] = useState(false);
  const [addStatus, setAddStatus] = useState("ACTIVE");
  const change = useClinicalChange<ProblemItem[]>((problems) => update({ problems }));

  const sorted = [...profile.problems].sort(
    (a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || a.icd10Code.localeCompare(b.icd10Code),
  );
  const current = sorted.filter((problem) => problem.status !== "RESOLVED");
  const resolved = sorted.filter((problem) => problem.status === "RESOLVED");

  const changeStatus = (problem: ProblemItem, status: string, resolvedDate: string | null = null) =>
    change.run(() => setProblemStatusAction(patientId, problem.id, status, resolvedDate, problem.updatedAt));

  return (
    <ClinicalCard
      title="Active Problem List"
      subtitle="ICD-10-CM"
      action={
        canEdit &&
        !adding && (
          <AddButton
            onClick={() => {
              setAddStatus("ACTIVE");
              setAdding(true);
            }}
          >
            Add Problem
          </AddButton>
        )
      }
    >
      {change.message && <Notice tone={change.message.tone}>{change.message.text}</Notice>}

      {adding && (
        <InlineForm<ProblemItem[]>
          id="problem"
          title="Add problem"
          submitLabel="Save problem"
          action={(formData) => addProblemAction(patientId, formData)}
          onSaved={(problems) => {
            update({ problems });
            setAdding(false);
          }}
          onCancel={() => setAdding(false)}
        >
          {(field) => (
            <div className="grid gap-3 sm:grid-cols-3">
              <Input name="icd10Code" label="ICD-10 code" required maxLength={10} placeholder="e.g. E11.9" {...field} />
              <Input
                name="description"
                label="Description"
                required
                maxLength={300}
                placeholder="e.g. Type 2 diabetes mellitus without complications"
                className="sm:col-span-2"
                {...field}
              />
              <Select
                name="status"
                label="Status"
                required
                options={PROBLEM_STATUS_LABELS}
                defaultValue="ACTIVE"
                onChange={setAddStatus}
                {...field}
              />
              <Input name="onsetDate" label="Onset date" type="date" max={today} {...field} />
              {addStatus === "RESOLVED" && (
                <Input name="resolvedDate" label="Resolved date" type="date" max={today} defaultValue={today} {...field} />
              )}
              <Input name="notes" label="Notes" maxLength={2000} className="sm:col-span-3" {...field} />
            </div>
          )}
        </InlineForm>
      )}

      {current.length === 0 ? (
        <EmptyState>No active problems recorded.</EmptyState>
      ) : (
        <ul className="divide-y divide-slate-100">
          {current.map((problem) => (
            <ProblemRow
              key={problem.id}
              problem={problem}
              canEdit={canEdit}
              pending={change.pending}
              today={today}
              onStatus={(status, date) => changeStatus(problem, status, date)}
            />
          ))}
        </ul>
      )}

      <Folded label="Resolved" count={resolved.length}>
        <ul className="divide-y divide-slate-100 opacity-80">
          {resolved.map((problem) => (
            <ProblemRow
              key={problem.id}
              problem={problem}
              canEdit={canEdit}
              pending={change.pending}
              today={today}
              onStatus={(status, date) => changeStatus(problem, status, date)}
            />
          ))}
        </ul>
      </Folded>
    </ClinicalCard>
  );
}

function ProblemRow({
  problem,
  canEdit,
  pending,
  today,
  onStatus,
}: {
  problem: ProblemItem;
  canEdit: boolean;
  pending: boolean;
  today: string;
  onStatus: (status: string, resolvedDate: string | null) => void;
}) {
  const [resolving, setResolving] = useState(false);
  const [resolvedDate, setResolvedDate] = useState(today);

  return (
    <li className="py-2.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm">
            <span className="mr-2 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-700">{problem.icd10Code}</span>
            <span className="font-medium text-slate-900">{problem.description}</span>
          </p>
          <p className="mt-0.5 text-xs text-slate-600">
            {[
              problem.onsetDate ? `Onset ${formatIsoDate(problem.onsetDate)}` : "Onset unknown",
              problem.resolvedDate && `Resolved ${formatIsoDate(problem.resolvedDate)}`,
              problem.notes,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        {canEdit ? (
          <select
            aria-label={`Status of ${problem.description}`}
            value={resolving ? "RESOLVED" : problem.status}
            disabled={pending}
            onChange={(event) => {
              const status = event.target.value;
              if (status === "RESOLVED") setResolving(true);
              else {
                setResolving(false);
                onStatus(status, null);
              }
            }}
            className={`rounded-full border-0 py-0.5 pr-7 pl-2 text-xs font-medium ${PROBLEM_STATUS_CLASS[resolving ? "RESOLVED" : problem.status]}`}
          >
            {Object.entries(PROBLEM_STATUS_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        ) : (
          <Badge className={PROBLEM_STATUS_CLASS[problem.status]}>{PROBLEM_STATUS_LABELS[problem.status]}</Badge>
        )}
      </div>
      {resolving && (
        <div className="mt-2 flex flex-wrap items-end gap-2 rounded-md bg-slate-50 p-2">
          <label className="text-xs font-medium text-slate-700">
            Resolved date
            <input
              type="date"
              value={resolvedDate}
              max={today}
              min={problem.onsetDate ?? undefined}
              onChange={(event) => setResolvedDate(event.target.value)}
              className={`${INPUT_CLASS} w-40`}
            />
          </label>
          <SmallButton
            disabled={pending || !resolvedDate}
            onClick={() => {
              setResolving(false);
              onStatus("RESOLVED", resolvedDate);
            }}
          >
            Mark resolved
          </SmallButton>
          <SmallButton onClick={() => setResolving(false)}>Cancel</SmallButton>
        </div>
      )}
    </li>
  );
}
