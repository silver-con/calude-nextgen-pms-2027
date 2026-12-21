// Checks Documents tab input before it reaches the database. The rules mirror
// the CHECK constraints in the documents migration, so staff see a clear
// message instead of a database error.
import { DocumentCategory } from "@/app/generated/prisma/enums";
import type { ClinicalErrors } from "./clinical-format";
import type { Parsed } from "./clinical-input";
import { parseCodes, Reader } from "./lab-input";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const CPT = /^([0-9]{4}[0-9A-Z]|[A-Z][0-9]{4})$/;
const MAX_CPT_LENGTH = 100;
const MAX_UNITS = 9999;

export type DocumentInput = {
  title: string;
  category: DocumentCategory;
  documentDate: string;
  notes: string | null;
};

export type PriorAuthInput = {
  orderingProviderId: string;
  /** Null when the payer is typed in. */
  patientInsuranceId: string | null;
  payerName: string | null;
  serviceDescription: string;
  cptCodes: string | null;
  icd10Codes: string;
  notes: string | null;
};

export type SubmissionInput = { referenceNumber: string | null; notes: string | null };
export type ApprovalInput = {
  authNumber: string;
  decisionDate: string;
  effectiveDate: string;
  expirationDate: string;
  approvedUnits: number | null;
};
export type ApprovalEditInput = ApprovalInput & { usedUnits: number };
export type DenialInput = { denialReason: string; decisionDate: string };

/** Reads one form and collects its errors. */
class FormReader extends Reader {
  constructor(
    private readonly form: FormData,
    readonly found: ClinicalErrors = {},
  ) {
    super(Object.fromEntries(form), found);
  }

  get ok() {
    return Object.keys(this.found).length === 0;
  }

  private raw(name: string): string {
    const value = this.form.get(name);
    return typeof value === "string" ? value.trim() : "";
  }

  /** A required YYYY-MM-DD date, no later than `latest` if given. */
  date(name: string, label: string, latest?: string): string {
    const value = this.raw(name);
    if (!value) {
      this.fail(name, `${label} is required.`);
      return "";
    }
    const date = new Date(`${value}T00:00:00Z`);
    if (!ISO_DATE.test(value) || Number.isNaN(date.getTime()) || !date.toISOString().startsWith(value)) {
      this.fail(name, `Enter ${label.toLowerCase()} as a valid date.`);
      return "";
    }
    if (latest && value > latest) this.fail(name, `${label} can't be in the future.`);
    if (value < "1900-01-01") this.fail(name, `${label} is too far in the past.`);
    if (value > "2100-12-31") this.fail(name, `${label} is too far in the future.`);
    return value;
  }

  units(name: string, label: string, min: number): number | null {
    const value = this.raw(name);
    if (!value) return null;
    const units = Number(value);
    if (!/^\d+$/.test(value) || units < min || units > MAX_UNITS) {
      this.fail(name, `${label} must be a whole number from ${min} to ${MAX_UNITS}.`);
      return null;
    }
    return units;
  }

  /** "97110 97140" or "97110,97140" → "97110, 97140". */
  cptCodes(name: string): string | null {
    const codes = [...new Set(this.raw(name).toUpperCase().split(/[\s,;]+/).filter(Boolean))];
    const invalid = codes.find((code) => !CPT.test(code));
    if (invalid) this.fail(name, `${invalid.slice(0, 12)} is not a CPT or HCPCS code such as 72148 or J1885.`);
    const joined = codes.join(", ");
    if (joined.length > MAX_CPT_LENGTH) this.fail(name, "Too many codes. Remove some.");
    return joined || null;
  }
}

/** `today` is the clinic's date. */
export function parseDocumentForm(form: FormData, today: string): Parsed<DocumentInput> {
  const read = new FormReader(form);
  const title = read.line("title", "Title", 200, true);
  const category = Object.values(DocumentCategory).find((value) => value === form.get("category"));
  if (!category) read.fail("category", "Choose a category.");
  const documentDate = read.date("documentDate", "Document date", today);
  const notes = read.paragraphs("notes", "Notes", 1000);
  if (!read.ok || !title || !category) return { ok: false, errors: read.found };
  return { ok: true, input: { title, category, documentDate, notes } };
}

export function parsePriorAuthForm(form: FormData): Parsed<PriorAuthInput> {
  const read = new FormReader(form);
  const serviceDescription = read.line("serviceDescription", "Service", 300, true);
  const orderingProviderId = read.id("orderingProviderId", "Choose the ordering provider.");
  const typedPayer = form.get("patientInsuranceId") === "other";
  const patientInsuranceId = typedPayer ? null : read.id("patientInsuranceId", "Choose the payer.");
  const payerName = typedPayer ? read.line("payerName", "Payer name", 200, true) : null;
  const cptCodes = read.cptCodes("cptCodes");
  const codes = parseCodes(form.getAll("icd10Codes"));
  if (!codes.ok) read.fail("icd10Codes", codes.errors.icd10Codes);
  const notes = read.paragraphs("notes", "Notes", 1000);
  if (!read.ok || !serviceDescription || !orderingProviderId || !codes.ok) return { ok: false, errors: read.found };
  return {
    ok: true,
    input: { orderingProviderId, patientInsuranceId, payerName, serviceDescription, cptCodes, icd10Codes: codes.input, notes },
  };
}

export function parseSubmission(form: FormData): Parsed<SubmissionInput> {
  const read = new FormReader(form);
  const input = {
    referenceNumber: read.line("referenceNumber", "Reference number", 100),
    notes: read.paragraphs("notes", "Notes", 1000),
  };
  return read.ok ? { ok: true, input } : { ok: false, errors: read.found };
}

function readApproval(read: FormReader, today: string): ApprovalInput {
  const authNumber = read.line("authNumber", "Auth number", 100, true) ?? "";
  const decisionDate = read.date("decisionDate", "Decision date", today);
  const effectiveDate = read.date("effectiveDate", "Effective date");
  const expirationDate = read.date("expirationDate", "Expiration date");
  if (effectiveDate && expirationDate && expirationDate < effectiveDate) {
    read.fail("expirationDate", "Expiration date can't be before the effective date.");
  }
  return { authNumber, decisionDate, effectiveDate, expirationDate, approvedUnits: read.units("approvedUnits", "Approved units", 1) };
}

export function parseApproval(form: FormData, today: string): Parsed<ApprovalInput> {
  const read = new FormReader(form);
  const input = readApproval(read, today);
  return read.ok ? { ok: true, input } : { ok: false, errors: read.found };
}

export function parseApprovalEdit(form: FormData, today: string): Parsed<ApprovalEditInput> {
  const read = new FormReader(form);
  const approval = readApproval(read, today);
  const usedUnits = read.units("usedUnits", "Used units", 0);
  if (usedUnits === null) read.fail("usedUnits", "Used units is required.");
  else if (approval.approvedUnits !== null && usedUnits > approval.approvedUnits) {
    read.fail("usedUnits", "Used units can't be more than the approved units.");
  }
  return read.ok && usedUnits !== null ? { ok: true, input: { ...approval, usedUnits } } : { ok: false, errors: read.found };
}

export function parseDenial(form: FormData, today: string): Parsed<DenialInput> {
  const read = new FormReader(form);
  const denialReason = read.line("denialReason", "Denial reason", 500, true) ?? "";
  const decisionDate = read.date("decisionDate", "Decision date", today);
  return read.ok ? { ok: true, input: { denialReason, decisionDate } } : { ok: false, errors: read.found };
}
