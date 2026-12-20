// Labels, formatting and form setup shared by the patient pages (server and client).
import type {
  AdministrativeSex,
  ContactMethod,
  CoverageType,
  InsurancePriority,
  PolicyHolderRelationship,
} from "@/app/generated/prisma/enums";

export const SEX_LABELS: Record<AdministrativeSex, string> = {
  FEMALE: "Female",
  MALE: "Male",
  OTHER: "Other",
  UNKNOWN: "Unknown",
};

export const CONTACT_METHOD_LABELS: Record<ContactMethod, string> = {
  SMS: "Text message",
  PHONE: "Phone call",
  EMAIL: "Email",
};

export const PRIORITY_LABELS: Record<InsurancePriority, string> = {
  PRIMARY: "Primary",
  SECONDARY: "Secondary",
  TERTIARY: "Tertiary",
};

export const COVERAGE_LABELS: Record<CoverageType, string> = {
  COMMERCIAL: "Commercial",
  MEDICARE: "Medicare",
  MEDICAID: "Medicaid",
  WORKERS_COMP: "Workers' Comp",
  AUTO_NO_FAULT: "Auto / No-Fault",
  SELF_PAY: "Self-Pay",
};

export const RELATIONSHIP_LABELS: Record<PolicyHolderRelationship, string> = {
  SELF: "Self",
  SPOUSE: "Spouse",
  CHILD: "Child (patient is the dependent)",
  OTHER: "Other",
};

/** BCP 47 codes for the languages most often needed at US clinics. */
export const LANGUAGES: { code: string; label: string }[] = [
  { code: "en", label: "English" },
  { code: "es", label: "Spanish" },
  { code: "zh", label: "Chinese" },
  { code: "vi", label: "Vietnamese" },
  { code: "tl", label: "Tagalog" },
  { code: "ar", label: "Arabic" },
  { code: "ko", label: "Korean" },
  { code: "ru", label: "Russian" },
  { code: "fr", label: "French" },
  { code: "hi", label: "Hindi" },
  { code: "pt", label: "Portuguese" },
  { code: "ase", label: "American Sign Language" },
];

export const GENDER_IDENTITY_SUGGESTIONS = [
  "Woman",
  "Man",
  "Transgender woman",
  "Transgender man",
  "Non-binary",
  "Prefer not to say",
];

/** USPS codes: the 50 states, DC and the inhabited territories. */
export const US_STATES = [
  "AL", "AK", "AZ", "AR", "CA", "CO", "CT", "DE", "DC", "FL", "GA", "HI", "ID", "IL", "IN", "IA", "KS",
  "KY", "LA", "ME", "MD", "MA", "MI", "MN", "MS", "MO", "MT", "NE", "NV", "NH", "NJ", "NM", "NY", "NC",
  "ND", "OH", "OK", "OR", "PA", "RI", "SC", "SD", "TN", "TX", "UT", "VT", "VA", "WA", "WV", "WI", "WY",
  "AS", "GU", "MP", "PR", "VI",
];

// ─── Insurance form setup ───────────────────────────────────

export type InsuranceTextField = "payerName" | "payerId" | "planName" | "memberId" | "groupNumber";
export type InsuranceDateField = "effectiveDate" | "terminationDate";

type FieldSetup = { label: string; required?: boolean; placeholder?: string };

export type CoverageSetup = {
  /** Text fields shown for this type, in order. */
  fields: Partial<Record<InsuranceTextField, FieldSetup>>;
  dates: Partial<Record<InsuranceDateField, FieldSetup>>;
  /**
   * "choose": pick the relationship, and name/DOB unless Self.
   * "self": always the patient. "employer": the employer goes in policyHolderName.
   */
  holder: "choose" | "self" | "employer" | "none";
  defaultPayerName?: string;
};

export const COVERAGE_SETUP: Record<CoverageType, CoverageSetup> = {
  COMMERCIAL: {
    fields: {
      payerName: { label: "Insurance company", required: true, placeholder: "e.g. Blue Cross Blue Shield of Texas" },
      payerId: { label: "Payer ID (EDI)" },
      planName: { label: "Plan name" },
      memberId: { label: "Member ID", required: true },
      groupNumber: { label: "Group number" },
    },
    dates: { effectiveDate: { label: "Effective date" }, terminationDate: { label: "Termination date" } },
    holder: "choose",
  },
  MEDICARE: {
    fields: {
      payerName: { label: "Payer", required: true },
      payerId: { label: "Payer ID (EDI)" },
      planName: { label: "Plan", placeholder: "e.g. Part B, Medicare Advantage" },
      memberId: { label: "Medicare Beneficiary Identifier (MBI)", required: true, placeholder: "1EG4-TE5-MK73" },
    },
    dates: { effectiveDate: { label: "Effective date" }, terminationDate: { label: "Termination date" } },
    holder: "self",
    defaultPayerName: "Medicare",
  },
  MEDICAID: {
    fields: {
      payerName: { label: "State plan or managed care organization", required: true },
      payerId: { label: "Payer ID (EDI)" },
      planName: { label: "Plan name" },
      memberId: { label: "Medicaid ID", required: true },
    },
    dates: { effectiveDate: { label: "Effective date" }, terminationDate: { label: "Termination date" } },
    holder: "self",
  },
  WORKERS_COMP: {
    fields: {
      payerName: { label: "Workers' comp carrier", required: true },
      payerId: { label: "Payer ID (EDI)" },
      memberId: { label: "Claim number", required: true },
    },
    dates: { effectiveDate: { label: "Date of injury" } },
    holder: "employer",
  },
  AUTO_NO_FAULT: {
    fields: {
      payerName: { label: "Auto insurer", required: true },
      payerId: { label: "Payer ID (EDI)" },
      memberId: { label: "Claim number", required: true },
      groupNumber: { label: "Policy number" },
    },
    dates: { effectiveDate: { label: "Date of accident" } },
    holder: "choose",
  },
  SELF_PAY: { fields: {}, dates: {}, holder: "none", defaultPayerName: "Self Pay" },
};

// ─── Formatting ─────────────────────────────────────────────

/** A @db.Date value (UTC midnight) as YYYY-MM-DD. */
export function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** A @db.Date value as MM/DD/YYYY. */
export function formatDate(date: Date): string {
  const [year, month, day] = toIsoDate(date).split("-");
  return `${month}/${day}/${year}`;
}

/** Today's date in a time zone, as YYYY-MM-DD. */
export function todayIn(timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    new Date(),
  );
}

/** Whole years between a date of birth and today (YYYY-MM-DD). */
export function ageOn(dateOfBirth: Date, today: string): number {
  const [birthYear, birthMonth, birthDay] = toIsoDate(dateOfBirth).split("-").map(Number);
  const [year, month, day] = today.split("-").map(Number);
  const hadBirthday = month > birthMonth || (month === birthMonth && day >= birthDay);
  return year - birthYear - (hadBirthday ? 0 : 1);
}

/** "42 y", or months for children under 2. */
export function formatAge(dateOfBirth: Date, today: string): string {
  const years = ageOn(dateOfBirth, today);
  if (years >= 2) return `${years} y`;
  const [birthYear, birthMonth, birthDay] = toIsoDate(dateOfBirth).split("-").map(Number);
  const [year, month, day] = today.split("-").map(Number);
  const months = (year - birthYear) * 12 + (month - birthMonth) - (day < birthDay ? 1 : 0);
  return `${Math.max(0, months)} mo`;
}

/** 10 digits as (972) 555-0141. Anything else is returned unchanged. */
export function formatPhone(value: string): string {
  const digits = value.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  return digits.length === 10 ? `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}` : value;
}

export function fullName(patient: { firstName: string; middleName?: string | null; lastName: string }): string {
  return [patient.firstName, patient.middleName, patient.lastName].filter(Boolean).join(" ");
}

export function languageLabel(code: string | null): string | null {
  if (!code) return null;
  return LANGUAGES.find((language) => language.code === code)?.label ?? code;
}
