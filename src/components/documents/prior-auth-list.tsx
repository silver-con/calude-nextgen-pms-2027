"use client";

import { useState } from "react";
import { addUnitAction, savePriorAuthAction } from "@/app/(app)/patients/[patientId]/documents/actions";
import { formatDateTime, formatIsoDate } from "@/src/lib/clinical-format";
import {
  AUTH_STATUS_CLASS,
  AUTH_STATUS_LABELS,
  effectiveStatus,
  type PriorAuthItem,
  type PriorAuthOptions,
  unitBlock,
} from "@/src/lib/document-format";
import { AddButton, Badge, ClinicalCard, EmptyState, Notice, SmallButton, useClinicalChange } from "../clinical/ui";
import { PriorAuthDecision, STEP_LABELS, type Step, stepsFor } from "./prior-auth-decision";
import { PriorAuthForm } from "./prior-auth-form";
import { useFormSlot } from "./use-form-slot";

const NEW = "new";

export function PriorAuthList({
  patientId,
  initial,
  options,
  today,
  timeZone,
}: {
  patientId: string;
  initial: PriorAuthItem[];
  /** Null for people who can't manage prior authorizations. */
  options: PriorAuthOptions | null;
  today: string;
  timeZone: string;
}) {
  const [auths, setAuths] = useState(initial);
  const { open, show, close, markDirty } = useFormSlot();

  function store(saved: PriorAuthItem) {
    setAuths((current) =>
      current.some(({ id }) => id === saved.id)
        ? current.map((auth) => (auth.id === saved.id ? saved : auth))
        : [saved, ...current],
    );
  }
  function onSaved(saved: PriorAuthItem) {
    store(saved);
    close();
  }

  return (
    <ClinicalCard
      title={`Insurance Prior Authorizations (${auths.length})`}
      subtitle="Recorded here only. Nothing is sent to the payer."
      action={options && open !== NEW && <AddButton onClick={() => show(NEW)}>New Prior Auth</AddButton>}
    >
      <div onChange={markDirty}>
        {open === NEW && options && (
          <PriorAuthForm
            auth={null}
            options={options}
            action={(form) => savePriorAuthAction(patientId, null, form)}
            onSaved={onSaved}
            onDirty={markDirty}
            onCancel={() => show(null)}
          />
        )}
        {auths.length === 0 && open !== NEW && <EmptyState>No prior authorizations yet.</EmptyState>}
        <ul className="space-y-3">
          {auths.map((auth) => (
            <PriorAuthCard
              key={auth.id}
              patientId={patientId}
              auth={auth}
              options={options}
              today={today}
              timeZone={timeZone}
              openForm={open}
              onShow={show}
              onDirty={markDirty}
              onStore={store}
              onSaved={onSaved}
            />
          ))}
        </ul>
      </div>
    </ClinicalCard>
  );
}

function PriorAuthCard({
  patientId,
  auth,
  options,
  today,
  timeZone,
  openForm,
  onShow,
  onDirty,
  onStore,
  onSaved,
}: {
  patientId: string;
  auth: PriorAuthItem;
  options: PriorAuthOptions | null;
  today: string;
  timeZone: string;
  openForm: string | null;
  onShow: (key: string | null) => void;
  onDirty: () => void;
  onStore: (auth: PriorAuthItem) => void;
  onSaved: (auth: PriorAuthItem) => void;
}) {
  const { pending, run, message } = useClinicalChange(onStore);
  const status = effectiveStatus(auth, today);
  const ref = { patientId, id: auth.id, updatedAt: auth.updatedAt };
  const steps = options ? stepsFor(auth.status) : [];
  const editKey = `${auth.id}:edit`;
  const openStep = steps.find((step) => openForm === `${auth.id}:${step}`);
  const approved = status === "APPROVED" || status === "EXPIRED";

  return (
    <li className="rounded-md border border-slate-200 px-4 py-3 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="min-w-0 font-semibold break-words text-slate-900">{auth.serviceDescription}</h3>
        <Badge className={AUTH_STATUS_CLASS[status]}>{AUTH_STATUS_LABELS[status]}</Badge>
      </div>
      <p className="mt-1 text-slate-700">
        {auth.cptCodes && (
          <>
            CPT <span className="font-mono text-xs">{auth.cptCodes}</span> ·{" "}
          </>
        )}
        ICD-10 <span className="font-mono text-xs">{auth.icd10Codes}</span> · {auth.payerName}
      </p>
      <p className="mt-0.5 text-xs text-slate-500">
        Ordered by {auth.orderingProvider.name}
        {auth.submittedAt && ` · Submitted ${formatDateTime(auth.submittedAt, timeZone)}`}
        {auth.referenceNumber && ` · Ref # ${auth.referenceNumber}`}
        {auth.decisionDate && ` · Decision ${formatIsoDate(auth.decisionDate)}`}
      </p>

      {approved && (
        <p className="mt-1.5 text-slate-800">
          Auth # <span className="font-mono font-medium">{auth.authNumber}</span> · Valid {formatIsoDate(auth.effectiveDate)} –{" "}
          <span className={status === "EXPIRED" ? "font-semibold text-orange-800" : undefined}>
            {formatIsoDate(auth.expirationDate)}
            {status === "EXPIRED" && " (expired)"}
          </span>
        </p>
      )}
      {auth.denialReason && (
        <p className="mt-1.5 rounded-md bg-red-50 px-3 py-1.5 text-xs text-red-900">
          <span className="font-semibold">{status === "DENIED" ? "Denied:" : "Earlier denial:"}</span> {auth.denialReason}
        </p>
      )}
      {auth.notes && <p className="mt-1.5 text-xs whitespace-pre-line text-slate-600">{auth.notes}</p>}
      {approved && (
        <Units
          auth={auth}
          blocked={unitBlock(auth, today)}
          pending={pending}
          onUse={options ? () => run(() => addUnitAction(ref)) : null}
        />
      )}
      {message && (
        <div className="mt-2">
          <Notice tone={message.tone}>{message.text}</Notice>
        </div>
      )}

      {options && !openStep && openForm !== editKey && (
        <div className="mt-2.5 flex flex-wrap gap-2">
          {auth.status === "DRAFT" && (
            <SmallButton disabled={pending} onClick={() => onShow(editKey)}>
              Edit
            </SmallButton>
          )}
          {steps.map((step: Step) => (
            <SmallButton
              key={step}
              disabled={pending}
              tone={step === "deny" ? "danger" : "default"}
              onClick={() => onShow(`${auth.id}:${step}`)}
            >
              {STEP_LABELS[step]}
            </SmallButton>
          ))}
        </div>
      )}
      {/* A new key after each save, so a form starts from what was stored. */}
      {options && openForm === editKey && auth.status === "DRAFT" && (
        <div className="mt-3">
          <PriorAuthForm
            key={auth.updatedAt}
            auth={auth}
            options={options}
            action={(form) => savePriorAuthAction(patientId, ref, form)}
            onSaved={onSaved}
            onDirty={onDirty}
            onCancel={() => onShow(null)}
          />
        </div>
      )}
      {openStep && (
        <div className="mt-3">
          <PriorAuthDecision
            key={`${openStep}-${auth.updatedAt}`}
            step={openStep}
            auth={auth}
            recordRef={ref}
            today={today}
            onSaved={onSaved}
            onCancel={() => onShow(null)}
          />
        </div>
      )}
    </li>
  );
}

function Units({
  auth: { approvedUnits, usedUnits },
  blocked,
  pending,
  onUse,
}: {
  auth: PriorAuthItem;
  blocked: string | null;
  pending: boolean;
  onUse: (() => void) | null;
}) {
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
      {approvedUnits !== null && (
        <div
          role="progressbar"
          aria-label="Units used"
          aria-valuemin={0}
          aria-valuemax={approvedUnits}
          aria-valuenow={usedUnits}
          className="h-2 w-40 overflow-hidden rounded-full bg-slate-200"
        >
          <div className="h-full bg-teal-600" style={{ width: `${(usedUnits / approvedUnits) * 100}%` }} />
        </div>
      )}
      <span className="text-xs font-medium text-slate-800">
        {approvedUnits !== null
          ? `${usedUnits} / ${approvedUnits} units used`
          : `${usedUnits} ${usedUnits === 1 ? "unit" : "units"} used (no limit set)`}
      </span>
      {onUse && !blocked && (
        <SmallButton disabled={pending} onClick={onUse}>
          +1 Use Unit
        </SmallButton>
      )}
      {blocked && <span className="text-xs text-slate-500">{blocked}</span>}
    </div>
  );
}
