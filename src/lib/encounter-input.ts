// Checks encounter input before it reaches the database. The rules mirror the
// CHECK constraints in the encounters migration, so staff see a clear message
// instead of a database error.
import { VisitType } from "@/app/generated/prisma/enums";
import type { ClinicalErrors } from "./clinical-format";
import { normalizeIcd10, type Parsed, zonedTimeToUtc } from "./clinical-input";
import {
  MAX_DIAGNOSES,
  MAX_POINTERS,
  MAX_PROCEDURES,
  MAX_SOAP_LENGTH,
  SOAP_FIELDS,
  SOAP_LABELS,
  type SoapField,
} from "./encounter-format";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const ICD10 = /^[A-Z][0-9][0-9A-Z](\.[0-9A-Z]{1,4})?$/;
const CPT = /^([0-9]{4}[0-9A-Z]|[A-Z][0-9]{4})$/;
const MODIFIER = /^[0-9A-Z]{2}$/;

export type VisitHeaderInput = {
  encounterDate: Date;
  locationId: string;
  providerId: string;
  visitType: VisitType;
  chiefComplaint: string | null;
};

export type DiagnosisInput = {
  id: string | null;
  icd10Code: string;
  description: string;
  sequence: number;
  addToProblemList: boolean;
};

export type ProcedureInput = {
  id: string | null;
  cptCode: string;
  modifier: string | null;
  description: string;
  units: number;
  linkedDiagnosisSequence: string | null;
};

export type DraftInput = VisitHeaderInput &
  Record<SoapField, string | null> & { diagnoses: DiagnosisInput[]; procedures: ProcedureInput[] };

type Fields = Record<string, unknown>;

const asFields = (value: unknown): Fields => (typeof value === "object" && value !== null ? (value as Fields) : {});
const asList = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** One line of text, trimmed, with repeated spaces removed. Empty becomes null. */
function line(value: unknown): string | null {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ") || null : null;
}

/** Note text: line breaks are kept. */
function paragraphs(value: unknown): string | null {
  return typeof value === "string" ? value.replace(/\r\n?/g, "\n").trim() || null : null;
}

function rowId(value: unknown): string | null {
  return typeof value === "string" && UUID.test(value) ? value.toLowerCase() : null;
}

function parseHeader(fields: Fields, timeZone: string, now: Date, errors: ClinicalErrors): VisitHeaderInput | null {
  const local = line(fields.encounterDate);
  const encounterDate = local ? zonedTimeToUtc(local, timeZone) : null;
  if (!local) errors.encounterDate = "Enter the visit date and time.";
  else if (!encounterDate) errors.encounterDate = "Enter a valid date and time.";
  else if (encounterDate.getTime() > now.getTime() + 5 * 60_000) errors.encounterDate = "Visit date can't be in the future.";
  else if (encounterDate.getUTCFullYear() < 1900) errors.encounterDate = "Visit date is too far in the past.";

  const locationId = rowId(fields.locationId);
  if (!locationId) errors.locationId = "Choose a facility.";
  const providerId = rowId(fields.providerId);
  if (!providerId) errors.providerId = "Choose a provider.";
  const visitType = Object.values(VisitType).find((value) => value === fields.visitType);
  if (!visitType) errors.visitType = "Choose a visit type.";
  const chiefComplaint = line(fields.chiefComplaint);
  if (chiefComplaint && chiefComplaint.length > 500) {
    errors.chiefComplaint = "Chief complaint must be 500 characters or fewer.";
  }

  if (!encounterDate || !locationId || !providerId || !visitType) return null;
  return { encounterDate, locationId, providerId, visitType, chiefComplaint };
}

export function parseNewVisit(formData: FormData, timeZone: string, now = new Date()): Parsed<VisitHeaderInput> {
  const errors: ClinicalErrors = {};
  const input = parseHeader(Object.fromEntries(formData), timeZone, now, errors);
  return input && Object.keys(errors).length === 0 ? { ok: true, input } : { ok: false, errors };
}

function parseDescription(value: unknown, name: string, errors: ClinicalErrors): string {
  const description = line(value);
  if (!description) errors[name] = "Description is required.";
  else if (description.length > 300) errors[name] = "Description must be 300 characters or fewer.";
  return description ?? "";
}

/** The whole draft from the editor. Error keys look like "diagnoses.0.icd10Code". */
export function parseDraft(payload: unknown, timeZone: string, now = new Date()): Parsed<DraftInput> {
  const errors: ClinicalErrors = {};
  const fields = asFields(payload);
  const header = parseHeader(fields, timeZone, now, errors);

  const soap = {} as Record<SoapField, string | null>;
  for (const field of SOAP_FIELDS) {
    soap[field] = paragraphs(fields[field]);
    if ((soap[field]?.length ?? 0) > MAX_SOAP_LENGTH) {
      errors[field] = `${SOAP_LABELS[field]} must be ${MAX_SOAP_LENGTH.toLocaleString("en-US")} characters or fewer.`;
    }
  }

  const rawDiagnoses = asList(fields.diagnoses);
  if (rawDiagnoses.length > MAX_DIAGNOSES) errors.form = `A visit can have up to ${MAX_DIAGNOSES} diagnoses.`;
  const diagnoses = rawDiagnoses.slice(0, MAX_DIAGNOSES).map((raw, index): DiagnosisInput => {
    const row = asFields(raw);
    const name = `diagnoses.${index}`;
    const icd10Code = normalizeIcd10(line(row.icd10Code) ?? "");
    if (!ICD10.test(icd10Code)) errors[`${name}.icd10Code`] = "Enter an ICD-10-CM code such as I10 or E11.9.";
    return {
      id: rowId(row.id),
      icd10Code,
      description: parseDescription(row.description, `${name}.description`, errors),
      sequence: index + 1,
      addToProblemList: row.addToProblemList === true,
    };
  });
  diagnoses.forEach(({ icd10Code }, index) => {
    if (icd10Code && diagnoses.findIndex((other) => other.icd10Code === icd10Code) < index) {
      errors[`diagnoses.${index}.icd10Code`] = `${icd10Code} is already on this visit.`;
    }
  });

  const rawProcedures = asList(fields.procedures);
  if (rawProcedures.length > MAX_PROCEDURES) errors.form = `A visit can have up to ${MAX_PROCEDURES} procedure codes.`;
  const procedures = rawProcedures.slice(0, MAX_PROCEDURES).map((raw, index): ProcedureInput => {
    const row = asFields(raw);
    const name = `procedures.${index}`;
    const cptCode = (line(row.cptCode) ?? "").toUpperCase();
    if (!CPT.test(cptCode)) errors[`${name}.cptCode`] = "Enter a 5-character code such as 99213 or G0439.";

    const modifiers = (line(row.modifier) ?? "").toUpperCase().split(/[\s,]+/).filter(Boolean);
    if (modifiers.length > 4 || modifiers.some((modifier) => !MODIFIER.test(modifier))) {
      errors[`${name}.modifier`] = "Up to 4 two-character modifiers, e.g. 25,95.";
    } else if (new Set(modifiers).size < modifiers.length) {
      errors[`${name}.modifier`] = "The same modifier is entered twice.";
    }

    const rawUnits = line(row.units) ?? "";
    const units = /^\d{1,3}$/.test(rawUnits) ? Number(rawUnits) : 0;
    if (units < 1) errors[`${name}.units`] = "1 to 999.";

    const pointers = asList(row.pointers);
    if (
      pointers.length > MAX_POINTERS ||
      new Set(pointers).size < pointers.length ||
      pointers.some((pointer) => !diagnoses.some(({ sequence }) => sequence === pointer))
    ) {
      errors[`${name}.pointers`] = `Choose up to ${MAX_POINTERS} diagnoses from this visit.`;
    }
    return {
      id: rowId(row.id),
      cptCode,
      modifier: modifiers.join(",") || null,
      description: parseDescription(row.description, `${name}.description`, errors),
      units,
      linkedDiagnosisSequence: pointers.join(",") || null,
    };
  });

  if (!header || Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, input: { ...header, ...soap, diagnoses, procedures } };
}

export type AmendmentInput = { reason: string; amendmentText: string };

export function parseAmendment(formData: FormData): Parsed<AmendmentInput> {
  const errors: ClinicalErrors = {};
  const reason = line(formData.get("reason"));
  if (!reason) errors.reason = "Enter the reason for the amendment.";
  else if (reason.length > 500) errors.reason = "Reason must be 500 characters or fewer.";
  const amendmentText = paragraphs(formData.get("amendmentText"));
  if (!amendmentText) errors.amendmentText = "Enter the added or corrected information.";
  else if (amendmentText.length > MAX_SOAP_LENGTH) {
    errors.amendmentText = `Amendment must be ${MAX_SOAP_LENGTH.toLocaleString("en-US")} characters or fewer.`;
  }
  if (!reason || !amendmentText || Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, input: { reason, amendmentText } };
}
