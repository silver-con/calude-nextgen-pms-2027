// Labels, badge styles and plain data shapes for encounters. Safe to import
// from client components: no database access here.
import type { EncounterStatus, VisitType } from "@/app/generated/prisma/enums";

export const VISIT_TYPE_LABELS: Record<VisitType, string> = {
  NEW_PATIENT: "New patient",
  ESTABLISHED_PATIENT: "Established patient",
  FOLLOW_UP: "Follow-up",
  ANNUAL_PHYSICAL: "Annual physical",
  URGENT_CARE: "Urgent care",
  TELEHEALTH: "Telehealth",
};

export const ENCOUNTER_STATUS_CLASS: Record<EncounterStatus, string> = {
  DRAFT: "bg-amber-100 text-amber-900",
  SIGNED: "bg-emerald-100 text-emerald-800",
  AMENDED: "bg-blue-100 text-blue-800",
};

export const SOAP_FIELDS = ["subjective", "objective", "assessment", "plan"] as const;
export type SoapField = (typeof SOAP_FIELDS)[number];

export const SOAP_LABELS: Record<SoapField, string> = {
  subjective: "Subjective",
  objective: "Objective",
  assessment: "Assessment",
  plan: "Plan",
};

/** Database limits: 12 diagnoses per visit (CMS-1500), 4 pointers per procedure. */
export const MAX_DIAGNOSES = 12;
export const MAX_PROCEDURES = 50;
export const MAX_POINTERS = 4;
export const MAX_SOAP_LENGTH = 20_000;

// ─── Data sent to the browser ───────────────────────────────

export type Option = { id: string; name: string };

export type DiagnosisItem = {
  id: string;
  icd10Code: string;
  description: string;
  sequence: number;
  addToProblemList: boolean;
};

export type ProcedureItem = {
  id: string;
  cptCode: string;
  /** Comma-separated, e.g. "25,95". */
  modifier: string | null;
  description: string;
  units: number;
  /** Comma-separated diagnosis sequences, e.g. "1,2". */
  linkedDiagnosisSequence: string | null;
};

export type AmendmentItem = {
  id: string;
  reason: string;
  amendmentText: string;
  amendedBy: string;
  createdAt: string;
};

export type EncounterSummary = {
  id: string;
  encounterDate: string;
  visitType: VisitType;
  status: EncounterStatus;
  chiefComplaint: string | null;
  provider: string;
  icd10Codes: string[];
  /** e.g. "99214-25", "J3301 x4" */
  cptCodes: string[];
};

export type EncounterDetail = Record<SoapField, string | null> & {
  id: string;
  encounterDate: string;
  visitType: VisitType;
  status: EncounterStatus;
  chiefComplaint: string | null;
  location: Option;
  provider: Option;
  signedAt: string | null;
  signedBy: string | null;
  updatedAt: string;
  diagnoses: DiagnosisItem[];
  procedures: ProcedureItem[];
  amendments: AmendmentItem[];
};

// ─── Draft as the editor submits it ─────────────────────────

export type DraftPayload = Record<SoapField, string> & {
  /** Clinic wall-clock time, YYYY-MM-DDTHH:mm. */
  encounterDate: string;
  locationId: string;
  providerId: string;
  visitType: string;
  chiefComplaint: string;
  /** In sequence order: the first is diagnosis 1. A null id is a new row. */
  diagnoses: { id: string | null; icd10Code: string; description: string; addToProblemList: boolean }[];
  procedures: {
    id: string | null;
    cptCode: string;
    modifier: string;
    units: string;
    description: string;
    /** Diagnosis sequences, first is the primary pointer. */
    pointers: number[];
  }[];
};

/** What still has to be filled in before a note can be signed. */
export function missingToSign(
  note: Record<SoapField, string | null> & { chiefComplaint: string | null; diagnoses: unknown[] },
): string[] {
  const missing = note.chiefComplaint?.trim() ? [] : ["Chief complaint"];
  for (const field of SOAP_FIELDS) if (!note[field]?.trim()) missing.push(SOAP_LABELS[field]);
  if (note.diagnoses.length === 0) missing.push("At least one ICD-10 diagnosis");
  return missing;
}

/** "99214-25" or "J3301 x4". */
export function procedureTag({ cptCode, modifier, units }: Pick<ProcedureItem, "cptCode" | "modifier" | "units">) {
  return `${cptCode}${modifier ? `-${modifier.replaceAll(",", "-")}` : ""}${units > 1 ? ` x${units}` : ""}`;
}
