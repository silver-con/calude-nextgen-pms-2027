"use client";

import { useState } from "react";
import { recordVitalsAction } from "@/app/(app)/patients/[patientId]/clinical/actions";
import { formatDateTime, type VitalItem } from "@/src/lib/clinical-format";
import { useClinicalProfile } from "./clinical-profile-provider";
import { AddButton, ClinicalCard, EmptyState, InlineForm, Input } from "./ui";

const ROWS_SHOWN = 10;

const feetInches = (inches: number) => `${Math.floor(inches / 12)}′ ${Math.round((inches % 12) * 10) / 10}″`;
const bp = (vital: VitalItem) => (vital.bpSystolic !== null ? `${vital.bpSystolic}/${vital.bpDiastolic}` : null);

/** Temperature and BMI always show one decimal, as charted (98.0, 19.0). */
const oneDecimal = (key: keyof VitalItem, value: number) =>
  key === "tempFahrenheit" || key === "bmi" ? value.toFixed(1) : String(value);

/** The newest value of each measurement, which may come from different visits. */
function latestOf<K extends keyof VitalItem>(vitals: VitalItem[], key: K) {
  return vitals.find((vital) => vital[key] !== null) ?? null;
}

export function VitalsCard({
  patientId,
  canEdit,
  timeZone,
  nowLocal,
}: {
  patientId: string;
  canEdit: boolean;
  timeZone: string;
  /** Current clinic time as YYYY-MM-DDTHH:mm, the default "time taken". */
  nowLocal: string;
}) {
  const { profile, update } = useClinicalProfile();
  const [adding, setAdding] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const vitals = profile.vitals;
  const rows = showAll ? vitals : vitals.slice(0, ROWS_SHOWN);
  const when = (vital: VitalItem | null) => (vital ? formatDateTime(vital.recordedAt, timeZone).split(",")[0] : undefined);

  const bpVital = latestOf(vitals, "bpSystolic");
  const tiles: { label: string; value: string | null; unit?: string; vital: VitalItem | null }[] = [
    { label: "BP", value: bpVital && bp(bpVital), unit: "mmHg", vital: bpVital },
    ...(
      [
        ["HR", "heartRate", "bpm"],
        ["Temp", "tempFahrenheit", "°F"],
        ["SpO2", "spo2Percent", "%"],
        ["RR", "respiratoryRate", "/min"],
        ["Weight", "weightLbs", "lb"],
        ["BMI", "bmi", ""],
        ["Pain", "painScore", "/10"],
      ] as const
    ).map(([label, key, unit]) => {
      const vital = latestOf(vitals, key);
      const value = vital?.[key] ?? null;
      return { label, value: value === null ? null : oneDecimal(key, value), unit, vital };
    }),
  ];
  const heightVital = latestOf(vitals, "heightInches");
  tiles.splice(5, 0, {
    label: "Height",
    value: heightVital?.heightInches != null ? feetInches(heightVital.heightInches) : null,
    vital: heightVital,
  });

  return (
    <ClinicalCard
      title="Vitals"
      subtitle={vitals[0] ? `Last recorded ${formatDateTime(vitals[0].recordedAt, timeZone)}` : "None recorded"}
      action={canEdit && !adding && <AddButton onClick={() => setAdding(true)}>Record Vitals</AddButton>}
    >
      {adding && (
        <InlineForm<VitalItem[]>
          id="vitals"
          title="Record vitals"
          submitLabel="Save vitals"
          action={(formData) => recordVitalsAction(patientId, formData)}
          onSaved={(saved) => {
            update({ vitals: saved });
            setAdding(false);
          }}
          onCancel={() => setAdding(false)}
        >
          {(field) => (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Input
                name="recordedAt"
                label="Time taken"
                type="datetime-local"
                required
                defaultValue={nowLocal}
                className="col-span-2"
                {...field}
              />
              <Input name="bpSystolic" label="BP systolic" inputMode="numeric" placeholder="120" {...field} />
              <Input name="bpDiastolic" label="BP diastolic" inputMode="numeric" placeholder="80" {...field} />
              <Input name="heartRate" label="Heart rate (bpm)" inputMode="numeric" {...field} />
              <Input name="respiratoryRate" label="Resp. rate (/min)" inputMode="numeric" {...field} />
              <Input name="tempFahrenheit" label="Temp (°F)" inputMode="decimal" placeholder="98.6" {...field} />
              <Input name="spo2Percent" label="SpO2 (%)" inputMode="numeric" {...field} />
              <Input name="heightInches" label="Height (in)" inputMode="decimal" {...field} />
              <Input name="weightLbs" label="Weight (lb)" inputMode="decimal" {...field} />
              <Input name="painScore" label="Pain (0–10)" inputMode="numeric" {...field} />
              <Input name="notes" label="Notes" maxLength={1000} className="col-span-2 sm:col-span-4" {...field} />
              <p className="col-span-2 text-xs text-slate-500 sm:col-span-4">
                BMI is calculated automatically from height and weight when you save.
              </p>
            </div>
          )}
        </InlineForm>
      )}

      {vitals.length === 0 ? (
        <EmptyState>No vitals recorded yet.</EmptyState>
      ) : (
        <>
          <dl aria-label="Latest vitals" className="grid grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-2">
            {tiles.map((tile) => (
              <div key={tile.label} className="rounded-md border border-slate-200 px-2.5 py-2" title={when(tile.vital)}>
                <dt className="text-[11px] font-medium tracking-wide text-slate-500 uppercase">{tile.label}</dt>
                <dd className="mt-0.5 text-sm font-semibold whitespace-nowrap text-slate-900 tabular-nums">
                  {tile.value ?? <span className="font-normal text-slate-400">—</span>}
                  {tile.value && tile.unit && <span className="ml-0.5 text-xs font-normal text-slate-500">{tile.unit}</span>}
                </dd>
              </div>
            ))}
          </dl>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-xl text-left text-xs">
              <caption className="sr-only">Vitals flowsheet, newest first</caption>
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  {["Taken", "BP", "HR", "RR", "Temp", "SpO2", "Ht (in)", "Wt (lb)", "BMI", "Pain", "By"].map((label) => (
                    <th key={label} className="px-2 py-1.5 font-medium whitespace-nowrap">
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {rows.map((vital) => (
                  <tr key={vital.id} title={vital.notes ?? undefined}>
                    <td className="px-2 py-1.5 whitespace-nowrap text-slate-700">{formatDateTime(vital.recordedAt, timeZone)}</td>
                    <Cell>{bp(vital)}</Cell>
                    <Cell>{vital.heartRate}</Cell>
                    <Cell>{vital.respiratoryRate}</Cell>
                    <Cell>{vital.tempFahrenheit?.toFixed(1)}</Cell>
                    <Cell>{vital.spo2Percent}</Cell>
                    <Cell>{vital.heightInches}</Cell>
                    <Cell>{vital.weightLbs}</Cell>
                    <Cell>{vital.bmi?.toFixed(1)}</Cell>
                    <Cell>{vital.painScore}</Cell>
                    <td className="px-2 py-1.5 whitespace-nowrap text-slate-500">{vital.recordedBy}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {vitals.length > ROWS_SHOWN && (
            <button
              type="button"
              onClick={() => setShowAll(!showAll)}
              className="mt-2 text-xs font-medium text-teal-700 hover:underline"
            >
              {showAll ? "Show fewer" : `Show all ${vitals.length} entries`}
            </button>
          )}
        </>
      )}
    </ClinicalCard>
  );
}

function Cell({ children }: { children: React.ReactNode }) {
  return (
    <td className="px-2 py-1.5 whitespace-nowrap text-slate-900">
      {children ?? <span className="text-slate-300">—</span>}
    </td>
  );
}
