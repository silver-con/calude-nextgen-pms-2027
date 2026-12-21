import {
  type AllergyItem,
  bySeverity,
  formatDateTime,
  type MedicationItem,
  ROUTE_LABELS,
  SEVERITY_LABELS,
  severityChipClass,
  type VitalItem,
} from "@/src/lib/clinical-format";

const VITALS: { label: string; unit: string; read: (vital: VitalItem) => string | null }[] = [
  { label: "BP", unit: "mmHg", read: (v) => (v.bpSystolic === null ? null : `${v.bpSystolic}/${v.bpDiastolic}`) },
  { label: "HR", unit: "bpm", read: (v) => v.heartRate?.toString() ?? null },
  { label: "Temp", unit: "°F", read: (v) => v.tempFahrenheit?.toFixed(1) ?? null },
  { label: "SpO2", unit: "%", read: (v) => v.spo2Percent?.toString() ?? null },
  { label: "RR", unit: "/min", read: (v) => v.respiratoryRate?.toString() ?? null },
  { label: "Height", unit: "in", read: (v) => v.heightInches?.toString() ?? null },
  { label: "Weight", unit: "lb", read: (v) => v.weightLbs?.toString() ?? null },
  { label: "BMI", unit: "", read: (v) => v.bmi?.toFixed(1) ?? null },
  { label: "Pain", unit: "/10", read: (v) => v.painScore?.toString() ?? null },
];

/** Read-only vitals, allergies and medications shown beside the note. */
export function ClinicalContext({
  allergies,
  nkda,
  medications,
  vitals,
  timeZone,
}: {
  allergies: AllergyItem[];
  nkda: boolean;
  medications: MedicationItem[];
  /** Newest first. */
  vitals: VitalItem[];
  timeZone: string;
}) {
  const activeAllergies = allergies.filter(({ status }) => status === "ACTIVE").sort(bySeverity);
  const activeMedications = medications.filter(({ status }) => status === "ACTIVE");
  const day = (vital: VitalItem) => formatDateTime(vital.recordedAt, timeZone).split(",")[0];
  // The newest value of each measurement, which may come from different days.
  const latest = VITALS.flatMap(({ label, unit, read }) => {
    const vital = vitals.find((item) => read(item) !== null);
    return vital ? [{ label, unit, value: read(vital), date: day(vital) }] : [];
  });

  return (
    <div className="space-y-5 text-sm">
      <section>
        <h3 className="font-semibold text-slate-900">Latest vitals</h3>
        {latest.length === 0 ? (
          <p className="mt-1 text-slate-500">None recorded</p>
        ) : (
          <>
            <p className="text-xs text-slate-500">{day(vitals[0])}</p>
            <dl className="mt-1.5 space-y-1">
              {latest.map(({ label, unit, value, date }) => (
                <div key={label} className="flex justify-between gap-2">
                  <dt className="text-slate-600">{label}</dt>
                  <dd className="text-right font-medium text-slate-900">
                    {value} <span className="text-xs font-normal text-slate-500">{unit}</span>
                    {date !== day(vitals[0]) && (
                      <span className="block text-xs font-normal text-amber-800">from {date}</span>
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </>
        )}
      </section>

      <section>
        <h3 className="font-semibold text-slate-900">Active allergies</h3>
        {nkda && <p className="mt-1 font-medium text-emerald-800">NKDA (No Known Drug Allergies)</p>}
        {!nkda && activeAllergies.length === 0 && (
          <p className="mt-1 font-medium text-amber-800">Allergies not reviewed</p>
        )}
        <ul className="mt-1.5 space-y-1.5">
          {activeAllergies.map(({ id, substanceName, reaction, severity }) => (
            <li key={id} className={`rounded border px-2 py-1 ${severityChipClass(severity)}`}>
              <span className="font-medium">{substanceName}</span>
              <span className="block text-xs">
                {[severity && SEVERITY_LABELS[severity], reaction].filter(Boolean).join(" · ") || "Reaction not recorded"}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h3 className="font-semibold text-slate-900">Active medications</h3>
        {activeMedications.length === 0 && <p className="mt-1 text-slate-500">None recorded</p>}
        <ul className="mt-1.5 space-y-2">
          {activeMedications.map(({ id, medicationName, dosage, route, frequency }) => (
            <li key={id}>
              <span className="font-medium text-slate-900">{medicationName}</span>
              <span className="block text-xs text-slate-600">
                {[dosage, route && ROUTE_LABELS[route], frequency].filter(Boolean).join(" · ")}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
