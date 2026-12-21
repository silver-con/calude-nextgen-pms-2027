// Checks lab order input before it reaches the database. The rules mirror the
// CHECK constraints in the lab orders migration, so staff see a clear message
// instead of a database error.
import { LabAbnormalFlag, LabOrderPriority } from "@/app/generated/prisma/enums";
import type { ClinicalErrors } from "./clinical-format";
import { normalizeIcd10, type Parsed, zonedTimeToUtc } from "./clinical-input";
import { ICD10_PATTERN, MAX_ICD10_LENGTH, MAX_RESULT_ROWS, MAX_TESTS } from "./lab-format";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const CPT = /^([0-9]{4}[0-9A-Z]|[A-Z][0-9]{4})$/;
const LOINC = /^[0-9]{1,7}-[0-9]$/;

export type TestInput = {
  id: string | null;
  testCode: string;
  cptCode: string | null;
  testName: string;
  specimenType: string | null;
  /** As stored: "E78.5, E11.9". */
  icd10Codes: string;
};

export type OrderInput = {
  performingLabName: string;
  priority: LabOrderPriority;
  orderingProviderId: string;
  locationId: string;
  encounterId: string | null;
  clinicalNotes: string | null;
  tests: TestInput[];
};

export type ResultValues = {
  resultValue: string;
  unit: string | null;
  referenceRange: string | null;
  abnormalFlag: LabAbnormalFlag;
  notes: string | null;
};

export type ResultInput = ResultValues & { labOrderTestId: string; analyteName: string; loincCode: string | null };
export type ResultsInput = { resultedAt: Date; isFinal: boolean; rows: ResultInput[] };
export type CorrectionInput = ResultValues & { resultedAt: Date };

type Fields = Record<string, unknown>;

export const asFields = (value: unknown): Fields => (typeof value === "object" && value !== null ? (value as Fields) : {});
const asList = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

export function parseId(value: unknown): string | null {
  return typeof value === "string" && UUID.test(value) ? value.toLowerCase() : null;
}

/** Reads fields from an untrusted payload and collects their errors. */
export class Reader {
  constructor(
    private readonly fields: Fields,
    private readonly errors: ClinicalErrors,
    private readonly prefix = "",
  ) {}

  fail(name: string, message: string) {
    this.errors[this.prefix + name] ??= message;
  }

  /** One line of text, trimmed, with repeated spaces removed. Empty becomes null. */
  line(name: string, label: string, max: number, required = false): string | null {
    const raw = this.fields[name];
    const value = typeof raw === "string" ? raw.trim().replace(/\s+/g, " ") || null : null;
    if (!value && required) this.fail(name, `${label} is required.`);
    if (value && value.length > max) this.fail(name, `${label} must be ${max} characters or fewer.`);
    return value;
  }

  /** Free text: line breaks are kept. */
  paragraphs(name: string, label: string, max: number): string | null {
    const raw = this.fields[name];
    const value = typeof raw === "string" ? raw.replace(/\r\n?/g, "\n").trim() || null : null;
    if (value && value.length > max) this.fail(name, `${label} must be ${max} characters or fewer.`);
    return value;
  }

  id(name: string, message: string): string | null {
    const value = parseId(this.fields[name]);
    if (!value) this.fail(name, message);
    return value;
  }

  /** A clinic wall-clock time that is not in the future. */
  time(name: string, label: string, timeZone: string, now: Date): Date | null {
    const raw = this.fields[name];
    const value = typeof raw === "string" && raw ? zonedTimeToUtc(raw, timeZone) : null;
    if (!value) this.fail(name, `Enter ${label.toLowerCase()} as a valid date and time.`);
    else if (value.getTime() > now.getTime() + 5 * 60_000) this.fail(name, `${label} can't be in the future.`);
    else if (value.getUTCFullYear() < 1900) this.fail(name, `${label} is too far in the past.`);
    return value;
  }

  resultValues(): Omit<ResultValues, "abnormalFlag"> & { abnormalFlag: LabAbnormalFlag | undefined } {
    const abnormalFlag = Object.values(LabAbnormalFlag).find((flag) => flag === this.fields.abnormalFlag);
    if (!abnormalFlag) this.fail("abnormalFlag", "Choose a flag.");
    return {
      resultValue: this.line("resultValue", "Value", 100, true) ?? "",
      unit: this.line("unit", "Unit", 50),
      referenceRange: this.line("referenceRange", "Reference range", 100),
      abnormalFlag,
      notes: this.line("notes", "Note", 500),
    };
  }
}

/** Normalizes typed codes to the stored form, "E78.5, E11.9". */
function readCodes(value: unknown): { ok: true; codes: string } | { ok: false; message: string } {
  const codes = [
    ...new Set(
      asList(value)
        .filter((code): code is string => typeof code === "string" && code.trim() !== "")
        .map(normalizeIcd10),
    ),
  ];
  if (codes.length === 0) return { ok: false, message: "Add at least one ICD-10 code." };
  const invalid = codes.find((code) => !ICD10_PATTERN.test(code));
  if (invalid) return { ok: false, message: `${invalid.slice(0, 12)} is not an ICD-10-CM code such as I10 or E11.9.` };
  const joined = codes.join(", ");
  if (joined.length > MAX_ICD10_LENGTH) return { ok: false, message: "Too many codes for one test. Remove some." };
  return { ok: true, codes: joined };
}

export function parseCodes(value: unknown): Parsed<string> {
  const result = readCodes(value);
  return result.ok ? { ok: true, input: result.codes } : { ok: false, errors: { form: result.message, icd10Codes: result.message } };
}

/** The whole requisition. Error keys for tests look like "tests.0.icd10Codes". */
export function parseOrder(payload: unknown): Parsed<OrderInput> {
  const errors: ClinicalErrors = {};
  const fields = asFields(payload);
  const read = new Reader(fields, errors);
  const performingLabName = read.line("performingLabName", "Performing lab", 200, true);
  const priority = Object.values(LabOrderPriority).find((value) => value === fields.priority);
  if (!priority) read.fail("priority", "Choose a priority.");
  const orderingProviderId = read.id("orderingProviderId", "Choose the ordering provider.");
  const locationId = read.id("locationId", "Choose a facility.");
  const encounterId = fields.encounterId ? read.id("encounterId", "Choose a visit from the list.") : null;
  const clinicalNotes = read.paragraphs("clinicalNotes", "Clinical notes", 1000);

  const rawTests = asList(fields.tests);
  if (rawTests.length === 0) errors.form = "Add at least one test.";
  if (rawTests.length > MAX_TESTS) errors.form = `An order can have up to ${MAX_TESTS} tests.`;
  const tests = rawTests.slice(0, MAX_TESTS).map((raw, index): TestInput => {
    const row = asFields(raw);
    const test = new Reader(row, errors, `tests.${index}.`);
    const cptCode = test.line("cptCode", "CPT code", 10)?.toUpperCase() ?? null;
    if (cptCode && !CPT.test(cptCode)) test.fail("cptCode", "Enter a 5-character CPT code such as 80061.");
    const codes = readCodes(row.icd10Codes);
    if (!codes.ok) test.fail("icd10Codes", codes.message);
    return {
      id: parseId(row.id),
      testCode: test.line("testCode", "Test code", 20, true) ?? "",
      cptCode,
      testName: test.line("testName", "Test name", 200, true) ?? "",
      specimenType: test.line("specimenType", "Specimen", 100),
      icd10Codes: codes.ok ? codes.codes : "",
    };
  });
  tests.forEach(({ testCode }, index) => {
    if (testCode && tests.findIndex((other) => other.testCode === testCode) < index) {
      errors[`tests.${index}.testCode`] = `${testCode} is already on this order.`;
    }
  });

  if (!performingLabName || !priority || !orderingProviderId || !locationId || Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }
  return {
    ok: true,
    input: { performingLabName, priority, orderingProviderId, locationId, encounterId, clinicalNotes, tests },
  };
}

export function parseCollectedAt(value: unknown, timeZone: string, now = new Date()): Parsed<Date> {
  const errors: ClinicalErrors = {};
  const collectedAt = new Reader({ collectedAt: value }, errors).time("collectedAt", "Collection time", timeZone, now);
  return collectedAt && Object.keys(errors).length === 0 ? { ok: true, input: collectedAt } : { ok: false, errors };
}

export function parseReviewNotes(value: unknown): Parsed<string | null> {
  const errors: ClinicalErrors = {};
  const input = new Reader({ reviewNotes: value }, errors).paragraphs("reviewNotes", "Review notes", 1000);
  return Object.keys(errors).length === 0 ? { ok: true, input } : { ok: false, errors };
}

export function parseCancelReason(value: unknown): Parsed<string> {
  const errors: ClinicalErrors = {};
  const input = new Reader({ reason: value }, errors).line("reason", "Reason", 500, true);
  return input && Object.keys(errors).length === 0 ? { ok: true, input } : { ok: false, errors };
}

const isBlank = (value: unknown) => typeof value !== "string" || value.trim() === "";

/**
 * Entered results. Rows with nothing typed in are skipped, since a panel lists
 * every usual analyte. Error keys keep the row's position, e.g. "rows.3.abnormalFlag".
 */
export function parseResults(payload: unknown, timeZone: string, now = new Date()): Parsed<ResultsInput> {
  const errors: ClinicalErrors = {};
  const fields = asFields(payload);
  const resultedAt = new Reader(fields, errors).time("resultedAt", "Result time", timeZone, now);
  const rawRows = asList(fields.rows);
  if (rawRows.length > MAX_RESULT_ROWS) errors.form = `Enter up to ${MAX_RESULT_ROWS} results at a time.`;

  const rows = rawRows.slice(0, MAX_RESULT_ROWS).flatMap((raw, index): ResultInput[] => {
    const row = asFields(raw);
    if (["resultValue", "referenceRange", "abnormalFlag", "notes"].every((name) => isBlank(row[name]))) return [];
    const read = new Reader(row, errors, `rows.${index}.`);
    const loincCode = read.line("loincCode", "LOINC code", 10);
    if (loincCode && !LOINC.test(loincCode)) read.fail("loincCode", "Enter a LOINC code such as 2093-3.");
    const { abnormalFlag, ...values } = read.resultValues();
    return [
      {
        labOrderTestId: read.id("labOrderTestId", "Choose the test this belongs to.") ?? "",
        analyteName: read.line("analyteName", "Analyte", 200, true) ?? "",
        loincCode,
        ...values,
        abnormalFlag: abnormalFlag ?? "ABNORMAL",
      },
    ];
  });
  if (rows.length === 0) errors.form ??= "Enter at least one result.";
  if (!resultedAt || Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, input: { resultedAt, isFinal: fields.isFinal === true, rows } };
}

export function parseCorrection(payload: unknown, timeZone: string, now = new Date()): Parsed<CorrectionInput> {
  const errors: ClinicalErrors = {};
  const read = new Reader(asFields(payload), errors);
  const resultedAt = read.time("resultedAt", "Result time", timeZone, now);
  const { abnormalFlag, ...values } = read.resultValues();
  if (!resultedAt || !abnormalFlag || Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, input: { resultedAt, abnormalFlag, ...values } };
}
