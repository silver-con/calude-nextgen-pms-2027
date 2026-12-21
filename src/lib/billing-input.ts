// Checks billing input before it reaches the database. The rules mirror the
// CHECK constraints in the billing migration, so staff see a clear message
// instead of a database error.
import { BillingTransactionSource, BillingTransactionType, SuperbillStatus } from "@/app/generated/prisma/enums";
import { asUuid, line } from "./appointment-input";
import { PLACE_OF_SERVICE_LABELS, SOURCES_FOR_TYPE } from "./billing-format";
import type { ClinicalErrors } from "./clinical-format";
import { dateFromIso, normalizeIcd10, type Parsed } from "./clinical-input";
import { MAX_DIAGNOSES, MAX_POINTERS, MAX_PROCEDURES } from "./encounter-format";

const ICD10 = /^[A-Z][0-9][0-9A-Z](\.[0-9A-Z]{1,4})?$/;
const CPT = /^([0-9]{4}[0-9A-Z]|[A-Z][0-9]{4})$/;
const MODIFIER = /^[0-9A-Z]{2}$/;
/** $1,000,000. Keeps claim totals well inside the integer columns. */
const MAX_CENTS = 100_000_000;

type Fields = Record<string, unknown>;
const asFields = (value: unknown): Fields => (typeof value === "object" && value !== null ? (value as Fields) : {});
const asList = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const hasErrors = (errors: ClinicalErrors) => Object.keys(errors).length > 0;

/** "$1,234.5" as 123450 cents, without floating point. Null when it is not an amount. */
export function parseCents(value: unknown): number | null {
  const match = (line(value) ?? "").replace(/^\$\s*/, "").match(/^(\d{1,7}|\d{1,3}(?:,\d{3})+)(?:\.(\d{1,2}))?$/);
  if (!match) return null;
  const cents = Number(match[1].replaceAll(",", "")) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return cents <= MAX_CENTS ? cents : null;
}

function parseDescription(value: unknown, name: string, errors: ClinicalErrors): string {
  const description = line(value);
  if (!description) errors[name] = "Description is required.";
  else if (description.length > 300) errors[name] = "Description must be 300 characters or fewer.";
  return description ?? "";
}

function optionalText(value: unknown, name: string, label: string, max: number, errors: ClinicalErrors): string | null {
  const text = line(value);
  if (text && text.length > max) errors[name] = `${label} must be ${max} characters or fewer.`;
  return text;
}

// ─── Claims list ────────────────────────────────────────────

export type ClaimsQuery = { q: string; status: SuperbillStatus | "ALL"; page: number };

export function parseClaimsQuery(query: Record<string, string | string[] | undefined>): ClaimsQuery {
  const { q, status, page } = query;
  return {
    q: typeof q === "string" ? q.trim().slice(0, 100) : "",
    status: Object.values(SuperbillStatus).find((value) => value === status) ?? "ALL",
    page: typeof page === "string" && /^[1-9]\d{0,6}$/.test(page) ? Number(page) : 1,
  };
}

// ─── Draft claim ────────────────────────────────────────────

export type ClaimDiagnosisInput = { id: string | null; icd10Code: string; description: string; sequence: number };

export type ClaimLineInput = {
  id: string | null;
  sequence: number;
  cptCode: string;
  modifier: string | null;
  description: string;
  diagnosisPointers: string | null;
  units: number;
  unitChargeCents: number;
  lineTotalCents: number;
};

export type ClaimDraftInput = {
  placeOfServiceCode: string;
  notes: string | null;
  diagnoses: ClaimDiagnosisInput[];
  lines: ClaimLineInput[];
};

/** The whole draft from the editor. Error keys look like "lines.0.cptCode". */
export function parseClaimDraft(payload: unknown): Parsed<ClaimDraftInput> {
  const errors: ClinicalErrors = {};
  const fields = asFields(payload);

  const placeOfServiceCode = line(fields.placeOfServiceCode) ?? "";
  if (!Object.hasOwn(PLACE_OF_SERVICE_LABELS, placeOfServiceCode)) {
    errors.placeOfServiceCode = "Choose a place of service.";
  }
  // Line breaks in claim notes are kept.
  const notes = typeof fields.notes === "string" ? fields.notes.replace(/\r\n?/g, "\n").trim() || null : null;
  if (notes && notes.length > 2000) errors.notes = "Notes must be 2000 characters or fewer.";

  const rawDiagnoses = asList(fields.diagnoses);
  if (rawDiagnoses.length > MAX_DIAGNOSES) errors.form = `A claim can have up to ${MAX_DIAGNOSES} diagnoses.`;
  const diagnoses = rawDiagnoses.slice(0, MAX_DIAGNOSES).map((raw, index): ClaimDiagnosisInput => {
    const row = asFields(raw);
    const icd10Code = normalizeIcd10(line(row.icd10Code) ?? "");
    if (!ICD10.test(icd10Code)) errors[`diagnoses.${index}.icd10Code`] = "Enter an ICD-10-CM code such as I10 or E11.9.";
    return {
      id: asUuid(row.id),
      icd10Code,
      description: parseDescription(row.description, `diagnoses.${index}.description`, errors),
      sequence: index + 1,
    };
  });
  diagnoses.forEach(({ icd10Code }, index) => {
    if (icd10Code && diagnoses.findIndex((other) => other.icd10Code === icd10Code) < index) {
      errors[`diagnoses.${index}.icd10Code`] = `${icd10Code} is already on this claim.`;
    }
  });

  const rawLines = asList(fields.lines);
  if (rawLines.length > MAX_PROCEDURES) errors.form = `A claim can have up to ${MAX_PROCEDURES} charge lines.`;
  const lines = rawLines.slice(0, MAX_PROCEDURES).map((raw, index): ClaimLineInput => {
    const row = asFields(raw);
    const name = `lines.${index}`;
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
    const unitChargeCents = parseCents(row.fee);
    if (unitChargeCents === null) errors[`${name}.fee`] = "Enter an amount such as 115.00.";

    const pointers = asList(row.pointers);
    if (
      pointers.length > MAX_POINTERS ||
      new Set(pointers).size < pointers.length ||
      pointers.some((pointer) => !diagnoses.some(({ sequence }) => sequence === pointer))
    ) {
      errors[`${name}.pointers`] = `Choose up to ${MAX_POINTERS} diagnoses from this claim.`;
    }
    return {
      id: asUuid(row.id),
      sequence: index + 1,
      cptCode,
      modifier: modifiers.join(",") || null,
      description: parseDescription(row.description, `${name}.description`, errors),
      diagnosisPointers: pointers.join(",") || null,
      units,
      unitChargeCents: unitChargeCents ?? 0,
      lineTotalCents: units * (unitChargeCents ?? 0),
    };
  });
  if (lines.reduce((sum, row) => sum + row.lineTotalCents, 0) > MAX_CENTS) {
    errors.form = "A claim's charges can't be more than $1,000,000.";
  }

  return hasErrors(errors) ? { ok: false, errors } : { ok: true, input: { placeOfServiceCode, notes, diagnoses, lines } };
}

// ─── Ledger ─────────────────────────────────────────────────

export type TransactionInput = {
  type: BillingTransactionType;
  source: BillingTransactionSource;
  amountCents: number;
  transactionDate: Date;
  referenceNumber: string | null;
  notes: string | null;
};

export function parseTransaction(formData: FormData, today: string): Parsed<TransactionInput> {
  const errors: ClinicalErrors = {};
  const type = Object.values(BillingTransactionType).find((value) => value === formData.get("type"));
  if (!type) errors.type = "Choose what to post.";
  const source = Object.values(BillingTransactionSource).find((value) => value === formData.get("source"));
  if (!source || (type && !SOURCES_FOR_TYPE[type].includes(source))) errors.source = "Choose a source for this entry.";

  const amountCents = parseCents(formData.get("amount"));
  if (!amountCents) errors.amount = "Enter an amount above 0, such as 39.60.";

  const date = line(formData.get("transactionDate")) ?? "";
  const transactionDate = /^\d{4}-\d{2}-\d{2}$/.test(date) ? dateFromIso(date) : null;
  if (!transactionDate || Number.isNaN(transactionDate.getTime()) || !transactionDate.toISOString().startsWith(date)) {
    errors.transactionDate = "Enter a valid date.";
  } else if (date > today) errors.transactionDate = "The date can't be in the future.";
  else if (date < "1900-01-01") errors.transactionDate = "The date is too far in the past.";

  const referenceNumber = optionalText(formData.get("referenceNumber"), "referenceNumber", "Reference number", 100, errors);
  const notes = optionalText(formData.get("notes"), "notes", "Notes", 1000, errors);

  if (!type || !source || !amountCents || !transactionDate || hasErrors(errors)) return { ok: false, errors };
  return { ok: true, input: { type, source, amountCents, transactionDate, referenceNumber, notes } };
}

// ─── Fee schedule ───────────────────────────────────────────

export type FeeInput = { description: string; standardFeeCents: number };
export type NewFeeInput = FeeInput & { cptCode: string; modifier: string | null };

function parseFeeFields(formData: FormData, errors: ClinicalErrors): FeeInput {
  const description = parseDescription(formData.get("description"), "description", errors);
  const standardFeeCents = parseCents(formData.get("fee"));
  if (standardFeeCents === null) errors.fee = "Enter an amount such as 115.00.";
  return { description, standardFeeCents: standardFeeCents ?? 0 };
}

export function parseNewFee(formData: FormData): Parsed<NewFeeInput> {
  const errors: ClinicalErrors = {};
  const cptCode = (line(formData.get("cptCode")) ?? "").toUpperCase();
  if (!CPT.test(cptCode)) errors.cptCode = "Enter a 5-character code such as 99213 or G0439.";
  const modifier = line(formData.get("modifier"))?.toUpperCase() ?? null;
  if (modifier && !MODIFIER.test(modifier)) errors.modifier = "Two characters, such as 26 or TC.";
  const fields = parseFeeFields(formData, errors);
  return hasErrors(errors) ? { ok: false, errors } : { ok: true, input: { cptCode, modifier, ...fields } };
}

export function parseFeeUpdate(formData: FormData): Parsed<FeeInput & { isActive: boolean }> {
  const errors: ClinicalErrors = {};
  const fields = parseFeeFields(formData, errors);
  return hasErrors(errors)
    ? { ok: false, errors }
    : { ok: true, input: { ...fields, isActive: formData.get("isActive") === "yes" } };
}
