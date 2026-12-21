"use client";

import {
  approveAuthAction,
  denyAuthAction,
  editApprovalAction,
  type RecordRef,
  requestInfoAction,
  submitAuthAction,
} from "@/app/(app)/patients/[patientId]/documents/actions";
import type { PriorAuthorizationStatus } from "@/app/generated/prisma/enums";
import type { ActionResult } from "@/src/lib/clinical-format";
import type { PriorAuthItem } from "@/src/lib/document-format";
import { InlineForm, Input } from "../clinical/ui";
import { NotesField } from "./notes-field";

export type Step = "submit" | "info" | "resubmit" | "approve" | "deny" | "appeal" | "editApproval";

export const STEP_LABELS: Record<Step, string> = {
  submit: "Submit",
  info: "Request Info",
  resubmit: "Resubmit",
  approve: "Record Approval",
  deny: "Record Denial",
  appeal: "Appeal",
  editApproval: "Edit Approval",
};

const STEPS: Record<PriorAuthorizationStatus, Step[]> = {
  DRAFT: ["submit"],
  SUBMITTED: ["info", "approve", "deny"],
  PENDING_INFO: ["resubmit", "approve", "deny"],
  APPROVED: ["editApproval"],
  DENIED: ["appeal"],
  EXPIRED: ["editApproval"],
};

/** Takes the stored status. An approval past its last day has the same step as an expired one. */
export const stepsFor = (status: PriorAuthorizationStatus) => STEPS[status];

const TITLES: Record<Step, string> = {
  submit: "Mark as submitted to the payer",
  info: "The payer asked for more information",
  resubmit: "Mark as resubmitted to the payer",
  approve: "Record the payer's approval",
  deny: "Record the payer's denial",
  appeal: "Mark as appealed. The denial reason stays on the request.",
  editApproval: "Correct or extend the approval",
};

const NOTE_LABELS: Partial<Record<Step, string>> = { info: "Notes (what the payer needs)", appeal: "Notes (grounds for the appeal)" };

/** The small form behind one status button. */
export function PriorAuthDecision({
  step,
  auth,
  recordRef,
  today,
  onSaved,
  onCancel,
}: {
  step: Step;
  auth: PriorAuthItem;
  recordRef: RecordRef;
  today: string;
  onSaved: (auth: PriorAuthItem) => void;
  onCancel: () => void;
}) {
  const actions: Record<Step, (form: FormData) => Promise<ActionResult<PriorAuthItem>>> = {
    submit: (form) => submitAuthAction(recordRef, "DRAFT", form),
    resubmit: (form) => submitAuthAction(recordRef, "PENDING_INFO", form),
    appeal: (form) => submitAuthAction(recordRef, "DENIED", form),
    info: (form) => requestInfoAction(recordRef, form),
    approve: (form) => approveAuthAction(recordRef, form),
    deny: (form) => denyAuthAction(recordRef, form),
    editApproval: (form) => editApprovalAction(recordRef, form),
  };
  const editing = step === "editApproval";

  return (
    <InlineForm
      id={`${step}-${auth.id}`}
      title={TITLES[step]}
      submitLabel={editing ? "Save Approval" : STEP_LABELS[step]}
      action={actions[step]}
      onSaved={onSaved}
      onCancel={onCancel}
    >
      {(field) => {
        if (step === "approve" || editing) {
          return (
            <div className="grid gap-3 sm:grid-cols-3">
              <Input {...field} name="authNumber" label="Auth #" defaultValue={auth.authNumber ?? ""} maxLength={100} required />
              <Input
                {...field}
                name="decisionDate"
                label="Decision date"
                type="date"
                max={today}
                defaultValue={(editing && auth.decisionDate) || today}
                required
              />
              <Input
                {...field}
                name="approvedUnits"
                label="Approved units (blank = no limit)"
                inputMode="numeric"
                defaultValue={auth.approvedUnits ?? ""}
              />
              <Input {...field} name="effectiveDate" label="Valid from" type="date" defaultValue={auth.effectiveDate ?? ""} required />
              <Input
                {...field}
                name="expirationDate"
                label="Valid through"
                type="date"
                defaultValue={auth.expirationDate ?? ""}
                required
              />
              {editing && (
                <Input {...field} name="usedUnits" label="Used units" inputMode="numeric" defaultValue={auth.usedUnits} required />
              )}
            </div>
          );
        }
        if (step === "deny") {
          return (
            <div className="grid gap-3 sm:grid-cols-3">
              <Input
                {...field}
                name="denialReason"
                label="Denial reason"
                defaultValue=""
                maxLength={500}
                required
                className="sm:col-span-2"
              />
              <Input {...field} name="decisionDate" label="Decision date" type="date" max={today} defaultValue={today} required />
            </div>
          );
        }
        return (
          <div className="grid gap-3 sm:grid-cols-3">
            <Input
              {...field}
              name="referenceNumber"
              label="Payer reference #"
              defaultValue={auth.referenceNumber ?? ""}
              maxLength={100}
            />
            <NotesField {...field} label={NOTE_LABELS[step] ?? "Notes"} defaultValue={auth.notes} className="sm:col-span-2" />
          </div>
        );
      }}
    </InlineForm>
  );
}
