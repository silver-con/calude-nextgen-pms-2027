"use client";

import { useState } from "react";
import {
  addAllergyAction,
  setAllergyStatusAction,
  setNkdaAction,
} from "@/app/(app)/patients/[patientId]/clinical/actions";
import {
  ALLERGEN_TYPE_LABELS,
  ALLERGY_STATUS_LABELS,
  type AllergyItem,
  type AllergySection,
  bySeverity,
  formatDateTime,
  formatIsoDate,
  SEVERITY_LABELS,
  severityChipClass,
} from "@/src/lib/clinical-format";
import { useClinicalProfile } from "./clinical-profile-provider";
import { AddButton, Badge, ClinicalCard, EmptyState, Folded, InlineForm, Input, Notice, Select, SmallButton, useClinicalChange } from "./ui";

export function AllergiesCard({
  patientId,
  canEdit,
  timeZone,
  today,
}: {
  patientId: string;
  canEdit: boolean;
  timeZone: string;
  today: string;
}) {
  const { profile, update } = useClinicalProfile();
  const [adding, setAdding] = useState(false);
  const change = useClinicalChange<AllergySection>((section) => update(section));

  const active = profile.allergies.filter((allergy) => allergy.status === "ACTIVE").sort(bySeverity);
  const inactive = profile.allergies.filter((allergy) => allergy.status !== "ACTIVE");
  const hasActiveDrugAllergy = active.some((allergy) => allergy.allergenType === "MEDICATION");

  return (
    <ClinicalCard
      title="Allergies & NKDA"
      subtitle={`${active.length} active`}
      action={canEdit && !adding && <AddButton onClick={() => setAdding(true)}>Add Allergy</AddButton>}
    >
      {change.message && <Notice tone={change.message.tone}>{change.message.text}</Notice>}

      {adding && (
        <InlineForm<AllergySection>
          id="allergy"
          title="Add allergy"
          submitLabel="Save allergy"
          action={(formData) => addAllergyAction(patientId, formData)}
          onSaved={(section, notice) => {
            update(section);
            setAdding(false);
            change.setMessage(notice ? { tone: "info", text: notice } : null);
          }}
          onCancel={() => setAdding(false)}
        >
          {(field) => (
            <div className="grid gap-3 sm:grid-cols-2">
              <Select name="allergenType" label="Type" required placeholder="Choose…" options={ALLERGEN_TYPE_LABELS} {...field} />
              <Input name="substanceName" label="Substance" required maxLength={200} placeholder="e.g. Penicillin" {...field} />
              <Input name="reaction" label="Reaction" maxLength={500} placeholder="e.g. Hives" {...field} />
              <Select name="severity" label="Severity" placeholder="Unknown" options={SEVERITY_LABELS} {...field} />
              <Input name="onsetDate" label="Onset date" type="date" max={today} {...field} />
            </div>
          )}
        </InlineForm>
      )}

      <NkdaRow
        nkda={profile.nkda}
        timeZone={timeZone}
        canEdit={canEdit}
        hasActiveDrugAllergy={hasActiveDrugAllergy}
        pending={change.pending}
        onToggle={(on) => change.run(() => setNkdaAction(patientId, on))}
      />

      {active.length === 0 ? (
        <EmptyState>No active allergies recorded.</EmptyState>
      ) : (
        <ul className="divide-y divide-slate-100">
          {active.map((allergy) => (
            <AllergyRow key={allergy.id} allergy={allergy}>
              {canEdit && (
                <>
                  <SmallButton
                    disabled={change.pending}
                    onClick={() => change.run(() => setAllergyStatusAction(patientId, allergy.id, "RESOLVED", allergy.updatedAt))}
                  >
                    Resolve
                  </SmallButton>
                  <SmallButton
                    disabled={change.pending}
                    onClick={() => change.run(() => setAllergyStatusAction(patientId, allergy.id, "INACTIVE", allergy.updatedAt))}
                  >
                    Inactivate
                  </SmallButton>
                </>
              )}
            </AllergyRow>
          ))}
        </ul>
      )}

      <Folded label="Inactive & resolved" count={inactive.length}>
        <ul className="divide-y divide-slate-100 opacity-80">
          {inactive.map((allergy) => (
            <AllergyRow key={allergy.id} allergy={allergy}>
              <Badge className="bg-slate-100 text-slate-600">{ALLERGY_STATUS_LABELS[allergy.status]}</Badge>
              {canEdit && (
                <SmallButton
                  disabled={change.pending}
                  onClick={() => change.run(() => setAllergyStatusAction(patientId, allergy.id, "ACTIVE", allergy.updatedAt))}
                >
                  Reactivate
                </SmallButton>
              )}
            </AllergyRow>
          ))}
        </ul>
      </Folded>
    </ClinicalCard>
  );
}

function NkdaRow({
  nkda,
  timeZone,
  canEdit,
  hasActiveDrugAllergy,
  pending,
  onToggle,
}: {
  nkda: AllergySection["nkda"];
  timeZone: string;
  canEdit: boolean;
  hasActiveDrugAllergy: boolean;
  pending: boolean;
  onToggle: (on: boolean) => void;
}) {
  if (nkda) {
    return (
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2">
        <div className="text-sm">
          <span className="font-semibold text-emerald-900">✓ NKDA verified</span>
          <span className="block text-xs text-emerald-800">
            {nkda.recordedBy} · {formatDateTime(nkda.recordedAt, timeZone)}
          </span>
        </div>
        {canEdit && (
          <SmallButton disabled={pending} onClick={() => onToggle(false)}>
            Clear NKDA
          </SmallButton>
        )}
      </div>
    );
  }
  if (hasActiveDrugAllergy) return null;
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2">
      <span className="text-sm text-amber-900">Drug allergies not reviewed</span>
      {canEdit && (
        <button
          type="button"
          disabled={pending}
          onClick={() => onToggle(true)}
          className="rounded-md bg-emerald-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-60"
        >
          Mark NKDA
        </button>
      )}
    </div>
  );
}

function AllergyRow({ allergy, children }: { allergy: AllergyItem; children?: React.ReactNode }) {
  return (
    <li className="flex flex-wrap items-start justify-between gap-2 py-2.5">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-medium text-slate-900">{allergy.substanceName}</span>
          <span className={`rounded-full border px-2 py-0.5 text-xs font-medium ${severityChipClass(allergy.severity)}`}>
            {allergy.severity ? SEVERITY_LABELS[allergy.severity] : "Severity unknown"}
          </span>
        </p>
        <p className="mt-0.5 text-xs text-slate-600">
          {[
            ALLERGEN_TYPE_LABELS[allergy.allergenType],
            allergy.reaction ?? "Reaction unknown",
            allergy.onsetDate && `Onset ${formatIsoDate(allergy.onsetDate)}`,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </div>
      {children && <div className="flex shrink-0 items-center gap-1.5">{children}</div>}
    </li>
  );
}
