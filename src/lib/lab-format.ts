// Labels, badge styles, status rules and plain data shapes for lab orders.
// Safe to import from client components: no database access here.
import type { EncounterStatus, LabAbnormalFlag, LabOrderPriority, LabOrderStatus } from "@/app/generated/prisma/enums";
import type { Option } from "./encounter-format";

export const PRIORITY_LABELS: Record<LabOrderPriority, string> = {
  ROUTINE: "Routine",
  STAT: "STAT",
  FASTING: "Fasting",
};

export const PRIORITY_CLASS: Record<LabOrderPriority, string> = {
  ROUTINE: "bg-slate-100 text-slate-700",
  STAT: "bg-red-100 text-red-800",
  FASTING: "bg-amber-100 text-amber-900",
};

export const LAB_STATUS_LABELS: Record<LabOrderStatus, string> = {
  DRAFT: "Draft",
  ORDERED: "Ordered",
  SPECIMEN_COLLECTED: "Specimen Collected",
  IN_PROGRESS: "In Progress",
  PARTIAL_RESULTS: "Partial Results",
  FINAL_RESULTS: "Final Results",
  REVIEWED: "Reviewed",
  CANCELLED: "Cancelled",
};

export const LAB_STATUS_CLASS: Record<LabOrderStatus, string> = {
  DRAFT: "bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-200",
  ORDERED: "bg-sky-100 text-sky-800",
  SPECIMEN_COLLECTED: "bg-indigo-100 text-indigo-800",
  IN_PROGRESS: "bg-indigo-100 text-indigo-800",
  PARTIAL_RESULTS: "bg-violet-100 text-violet-800",
  FINAL_RESULTS: "bg-blue-100 text-blue-800",
  REVIEWED: "bg-emerald-100 text-emerald-800",
  CANCELLED: "bg-slate-200 text-slate-600",
};

export const FLAG_LABELS: Record<LabAbnormalFlag, string> = {
  NORMAL: "Normal",
  LOW: "Low",
  HIGH: "High",
  CRITICAL_LOW: "Critical Low",
  CRITICAL_HIGH: "Critical High",
  ABNORMAL: "Abnormal",
};

export const FLAG_CLASS: Record<LabAbnormalFlag, string> = {
  NORMAL: "bg-emerald-100 text-emerald-800",
  LOW: "bg-amber-100 text-amber-900",
  HIGH: "bg-amber-100 text-amber-900",
  ABNORMAL: "bg-amber-100 text-amber-900",
  CRITICAL_LOW: "bg-red-700 font-bold text-white",
  CRITICAL_HIGH: "bg-red-700 font-bold text-white",
};

export const isCritical = (flag: LabAbnormalFlag) => flag === "CRITICAL_LOW" || flag === "CRITICAL_HIGH";

/** Database limits: the ICD-10 list of one test, and what one order may hold. */
export const MAX_ICD10_LENGTH = 100;
export const MAX_TESTS = 30;
export const MAX_RESULT_ROWS = 100;
export const ICD10_PATTERN = /^[A-Z][0-9][0-9A-Z](\.[0-9A-Z]{1,4})?$/;

// ─── Status rules, shared by the server and the browser ─────

const inStatus =
  (...statuses: LabOrderStatus[]) =>
  (status: LabOrderStatus) =>
    statuses.includes(status);

export const canCollect = inStatus("ORDERED");
/** A cancelled order can't have results. The database checks this too. */
export const canCancel = inStatus("DRAFT", "ORDERED", "SPECIMEN_COLLECTED", "IN_PROGRESS");
export const canRecordResults = inStatus(
  "ORDERED",
  "SPECIMEN_COLLECTED",
  "IN_PROGRESS",
  "PARTIAL_RESULTS",
  "FINAL_RESULTS",
);
/** On a REVIEWED order, a correction first reopens it. */
export const canCorrect = inStatus("PARTIAL_RESULTS", "FINAL_RESULTS", "REVIEWED");
export const canEditCodes = inStatus(
  "ORDERED",
  "SPECIMEN_COLLECTED",
  "IN_PROGRESS",
  "PARTIAL_RESULTS",
  "FINAL_RESULTS",
);

// ─── Data sent to the browser ───────────────────────────────

export type LabTestItem = {
  id: string;
  testCode: string;
  cptCode: string | null;
  testName: string;
  icd10Codes: string[];
  specimenType: string | null;
};

export type LabResultRow = {
  id: string;
  labOrderTestId: string | null;
  analyteName: string;
  loincCode: string | null;
  resultValue: string;
  unit: string | null;
  referenceRange: string | null;
  abnormalFlag: LabAbnormalFlag;
  resultedAt: string;
  notes: string | null;
  replacesResultId: string | null;
  recordedBy: string;
  createdAt: string;
};

export type LabOrderItem = {
  id: string;
  orderNumber: string;
  performingLabName: string;
  priority: LabOrderPriority;
  clinicalNotes: string | null;
  status: LabOrderStatus;
  createdAt: string;
  orderedAt: string | null;
  collectedAt: string | null;
  cancellationReason: string | null;
  reviewedAt: string | null;
  reviewedBy: string | null;
  reviewNotes: string | null;
  createdBy: string;
  updatedAt: string;
  orderingProvider: Option;
  location: Option;
  encounter: { id: string; encounterDate: string; status: EncounterStatus } | null;
  tests: LabTestItem[];
  /** Every live result, corrected ones included, oldest first. */
  results: LabResultRow[];
};

/** A code the picker can suggest, from the linked visit or the problem list. */
export type CodeSuggestion = { icd10Code: string; description: string };

export type VisitChoice = {
  id: string;
  encounterDate: string;
  chiefComplaint: string | null;
  diagnoses: CodeSuggestion[];
};

export type OrderFormOptions = {
  providers: Option[];
  locations: Option[];
  visits: VisitChoice[];
  /** Active and Chronic problems. */
  problems: CodeSuggestion[];
  defaultProviderId: string;
  defaultLocationId: string;
};

export type ResultWithHistory = LabResultRow & {
  /** The values this one replaced, newest first. */
  earlier: LabResultRow[];
};

/**
 * Current results only, each with the values it replaced. A corrected result
 * keeps the place of the original in the list.
 */
export function currentResults(results: LabResultRow[]): ResultWithHistory[] {
  const correctionOf = new Map(results.flatMap((row) => (row.replacesResultId ? [[row.replacesResultId, row]] : [])));
  const known = new Set(results.map(({ id }) => id));
  return results
    .filter(({ replacesResultId }) => !replacesResultId || !known.has(replacesResultId))
    .map((original) => {
      const earlier: LabResultRow[] = [];
      let current = original;
      for (let next = correctionOf.get(current.id); next; next = correctionOf.get(current.id)) {
        earlier.unshift(current);
        current = next;
      }
      return { ...current, earlier };
    });
}

/** Codes in order, without repeats, dropping any that no longer fit the database column. */
export function fitCodes(codes: string[]): string[] {
  const kept: string[] = [];
  for (const code of codes) {
    if (!kept.includes(code) && [...kept, code].join(", ").length <= MAX_ICD10_LENGTH) kept.push(code);
  }
  return kept;
}

// ─── Forms as the browser submits them ──────────────────────

export type OrderPayload = {
  performingLabName: string;
  priority: string;
  orderingProviderId: string;
  locationId: string;
  encounterId: string;
  clinicalNotes: string;
  /** A null id is a new test. Saved tests keep their code and name. */
  tests: {
    id: string | null;
    testCode: string;
    cptCode: string;
    testName: string;
    specimenType: string;
    icd10Codes: string[];
  }[];
};

export type ResultFields = {
  analyteName: string;
  loincCode: string;
  resultValue: string;
  unit: string;
  referenceRange: string;
  abnormalFlag: string;
  notes: string;
};

export type ResultsPayload = {
  /** Clinic wall-clock time, YYYY-MM-DDTHH:mm. */
  resultedAt: string;
  isFinal: boolean;
  rows: (ResultFields & { labOrderTestId: string })[];
};

export type CorrectionPayload = Omit<ResultFields, "analyteName" | "loincCode"> & { resultedAt: string };
