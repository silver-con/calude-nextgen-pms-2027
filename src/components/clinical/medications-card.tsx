"use client";

import { useState } from "react";
import { addMedicationAction, setMedicationStatusAction } from "@/app/(app)/patients/[patientId]/clinical/actions";
import {
  formatIsoDate,
  MEDICATION_STATUS_CLASS,
  MEDICATION_STATUS_LABELS,
  type MedicationItem,
  ROUTE_LABELS,
} from "@/src/lib/clinical-format";
import { useClinicalProfile } from "./clinical-profile-provider";
import { AddButton, Badge, ClinicalCard, EmptyState, Folded, InlineForm, Input, Notice, Select, SmallButton, useClinicalChange } from "./ui";

export function MedicationsCard({ patientId, canEdit, today }: { patientId: string; canEdit: boolean; today: string }) {
  const { profile, update } = useClinicalProfile();
  const [adding, setAdding] = useState(false);
  const change = useClinicalChange<MedicationItem[]>((medications) => update({ medications }));

  const current = profile.medications.filter((med) => med.status === "ACTIVE" || med.status === "ON_HOLD");
  const past = profile.medications.filter((med) => med.status === "DISCONTINUED" || med.status === "COMPLETED");
  const setStatus = (med: MedicationItem, status: string) =>
    change.run(() => setMedicationStatusAction(patientId, med.id, status, med.updatedAt));

  return (
    <ClinicalCard
      title="Active Medications"
      subtitle={`${current.length} current`}
      action={canEdit && !adding && <AddButton onClick={() => setAdding(true)}>Add Medication</AddButton>}
    >
      {change.message && <Notice tone={change.message.tone}>{change.message.text}</Notice>}

      {adding && (
        <InlineForm<MedicationItem[]>
          id="medication"
          title="Add medication"
          submitLabel="Save medication"
          action={(formData) => addMedicationAction(patientId, formData)}
          onSaved={(medications) => {
            update({ medications });
            setAdding(false);
          }}
          onCancel={() => setAdding(false)}
        >
          {(field) => (
            <div className="grid gap-3 sm:grid-cols-3">
              <Input
                name="medicationName"
                label="Medication"
                required
                maxLength={200}
                placeholder="e.g. Metformin"
                className="sm:col-span-2"
                {...field}
              />
              <Input name="dosage" label="Dosage" maxLength={50} placeholder="e.g. 500 mg" {...field} />
              <Select name="route" label="Route" placeholder="Not set" options={ROUTE_LABELS} {...field} />
              <Input name="frequency" label="Frequency" maxLength={100} placeholder="e.g. Twice daily" {...field} />
              <Select
                name="status"
                label="Status"
                required
                options={{ ACTIVE: "Active", ON_HOLD: "On hold" }}
                defaultValue="ACTIVE"
                {...field}
              />
              <Input
                name="sig"
                label="Sig (patient instructions)"
                maxLength={1000}
                placeholder="e.g. Take 1 tablet by mouth twice daily with food"
                className="sm:col-span-3"
                {...field}
              />
              <Input
                name="prescribedByName"
                label="Prescriber"
                maxLength={200}
                placeholder="e.g. Dr. Jane Smith (Cardiology)"
                className="sm:col-span-2"
                {...field}
              />
              <Input name="startDate" label="Start date" type="date" max={today} {...field} />
            </div>
          )}
        </InlineForm>
      )}

      {current.length === 0 ? (
        <EmptyState>No current medications recorded.</EmptyState>
      ) : (
        <ul className="divide-y divide-slate-100">
          {current.map((med) => (
            <MedicationRow key={med.id} med={med}>
              {canEdit && (
                <>
                  {med.status === "ACTIVE" ? (
                    <SmallButton disabled={change.pending} onClick={() => setStatus(med, "ON_HOLD")}>
                      Hold
                    </SmallButton>
                  ) : (
                    <SmallButton disabled={change.pending} onClick={() => setStatus(med, "ACTIVE")}>
                      Resume
                    </SmallButton>
                  )}
                  <SmallButton tone="danger" disabled={change.pending} onClick={() => setStatus(med, "DISCONTINUED")}>
                    Discontinue
                  </SmallButton>
                </>
              )}
            </MedicationRow>
          ))}
        </ul>
      )}

      <Folded label="Discontinued & completed" count={past.length}>
        <ul className="divide-y divide-slate-100 opacity-80">
          {past.map((med) => (
            <MedicationRow key={med.id} med={med} />
          ))}
        </ul>
      </Folded>
    </ClinicalCard>
  );
}

function MedicationRow({ med, children }: { med: MedicationItem; children?: React.ReactNode }) {
  const dates = [
    med.startDate && `Started ${formatIsoDate(med.startDate)}`,
    med.endDate && `Ended ${formatIsoDate(med.endDate)}`,
  ].filter(Boolean);
  return (
    <li className="py-2.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-medium text-slate-900">
              {med.medicationName}
              {med.dosage && <span className="font-normal text-slate-700"> {med.dosage}</span>}
            </span>
            <Badge className={MEDICATION_STATUS_CLASS[med.status]}>{MEDICATION_STATUS_LABELS[med.status]}</Badge>
          </p>
          <p className="mt-0.5 text-xs text-slate-600">
            {[med.route && ROUTE_LABELS[med.route], med.frequency, med.prescribedByName && `Prescriber: ${med.prescribedByName}`]
              .filter(Boolean)
              .join(" · ") || "Route and frequency not recorded"}
          </p>
          {med.sig && <p className="mt-0.5 text-xs text-slate-500 italic">Sig: {med.sig}</p>}
          {dates.length > 0 && <p className="mt-0.5 text-xs text-slate-500">{dates.join(" · ")}</p>}
        </div>
        {children && <div className="flex shrink-0 items-center gap-1.5">{children}</div>}
      </div>
    </li>
  );
}
