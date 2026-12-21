import Link from "next/link";
import { formatDateTime } from "@/src/lib/clinical-format";
import { type EncounterSummary, VISIT_TYPE_LABELS } from "@/src/lib/encounter-format";
import { EmptyState } from "../clinical/ui";
import { StatusBadge } from "./status-badge";

/** The patient's visits, newest first. */
export function EncounterList({
  patientId,
  encounters,
  timeZone,
}: {
  patientId: string;
  encounters: EncounterSummary[];
  timeZone: string;
}) {
  if (encounters.length === 0) return <EmptyState>No visits recorded.</EmptyState>;
  return (
    <ol className="divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200 bg-white">
      {encounters.map((encounter) => (
        <li key={encounter.id}>
          {/* No prefetch: opening a note is an audited VIEW. */}
          <Link
            href={`/patients/${patientId}/encounters/${encounter.id}`}
            prefetch={false}
            className="block px-5 py-4 hover:bg-slate-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-teal-700"
          >
            <span className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-semibold text-slate-900">
                {formatDateTime(encounter.encounterDate, timeZone)}
                <span className="ml-3 font-normal text-slate-600">{VISIT_TYPE_LABELS[encounter.visitType]}</span>
              </span>
              <StatusBadge status={encounter.status} />
            </span>
            <span className="mt-1 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm">
              <span className={encounter.chiefComplaint ? "text-slate-900" : "text-slate-500"}>
                {encounter.chiefComplaint ?? "No chief complaint yet"}
              </span>
              <span className="text-slate-600">{encounter.provider}</span>
            </span>
            <CodeTags label="ICD-10" codes={encounter.icd10Codes} />
            <CodeTags label="CPT" codes={encounter.cptCodes} />
          </Link>
        </li>
      ))}
    </ol>
  );
}

function CodeTags({ label, codes }: { label: string; codes: string[] }) {
  if (codes.length === 0) return null;
  return (
    <span className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
      <span className="w-12 text-slate-500">{label}</span>
      {codes.map((code, index) => (
        <span key={`${code}-${index}`} className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-slate-800">
          {code}
        </span>
      ))}
    </span>
  );
}
