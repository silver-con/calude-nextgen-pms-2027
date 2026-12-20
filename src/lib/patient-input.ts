// Checks and normalizes the patient form. Field names here match the form inputs.
import type {
  AdministrativeSex,
  ContactMethod,
  CoverageType,
  PolicyHolderRelationship,
} from "@/app/generated/prisma/enums";
import {
  CONTACT_METHOD_LABELS,
  COVERAGE_LABELS,
  COVERAGE_SETUP,
  formatPhone,
  RELATIONSHIP_LABELS,
  SEX_LABELS,
  toIsoDate,
  US_STATES,
} from "./patient-format";

/** Form values by input name, used to refill the form. */
export type FormValues = Record<string, string>;
/** Error messages by input name. "form" is for errors not tied to one field. */
export type FieldErrors = Record<string, string>;

export const EDITABLE_PRIORITIES = ["PRIMARY", "SECONDARY"] as const;
export type EditablePriority = (typeof EDITABLE_PRIORITIES)[number];

export type InsuranceInput = {
  priority: EditablePriority;
  coverageType: CoverageType;
  payerName: string;
  payerId: string | null;
  planName: string | null;
  memberId: string | null;
  groupNumber: string | null;
  policyHolderName: string | null;
  policyHolderDob: Date | null;
  relationshipToPatient: PolicyHolderRelationship;
  effectiveDate: Date | null;
  terminationDate: Date | null;
};

export type PatientInput = {
  isActive: boolean;
  firstName: string;
  middleName: string | null;
  lastName: string;
  preferredName: string | null;
  dateOfBirth: Date;
  administrativeSex: AdministrativeSex;
  genderIdentity: string | null;
  preferredLanguage: string | null;
  /** Undefined keeps the stored value, null removes it. */
  ssnLast4: string | null | undefined;
  email: string | null;
  phoneMobile: string | null;
  phoneHome: string | null;
  preferredContactMethod: ContactMethod | null;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  primaryProviderId: string | null;
  preferredPharmacyName: string | null;
  preferredPharmacyNcpdpId: string | null;
  preferredPharmacyPhone: string | null;
  preferredPharmacyAddress: string | null;
  emergencyContactName: string | null;
  emergencyContactRelationship: string | null;
  emergencyContactPhone: string | null;
  insurances: InsuranceInput[];
};

export type ParseResult = { ok: true; input: PatientInput } | { ok: false; errors: FieldErrors };

const UUID_PATTERN = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const LANGUAGE_PATTERN = /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i;
// CMS format: no S, L, O, I, B or Z.
const MBI_PATTERN = /^[1-9][AC-HJKMNP-RT-Y][AC-HJKMNP-RT-Y0-9]\d[AC-HJKMNP-RT-Y][AC-HJKMNP-RT-Y0-9]\d[AC-HJKMNP-RT-Y]{2}\d{2}$/;

function isOneOf<T extends string>(labels: Record<T, string>, value: string): value is T {
  return Object.hasOwn(labels, value);
}

/** Copies the submitted text fields so the form can be shown again. */
export function formDataToValues(formData: FormData): FormValues {
  const values: FormValues = {};
  for (const [name, value] of formData) {
    if (typeof value === "string" && !name.startsWith("$ACTION")) values[name] = value;
  }
  return values;
}

/** today: YYYY-MM-DD in the clinic's time zone. */
export function parsePatientForm(values: FormValues, { today, isEdit }: { today: string; isEdit: boolean }): ParseResult {
  const errors: FieldErrors = {};
  const fail = (name: string, message: string) => {
    errors[name] ??= message;
  };

  const text = (name: string, maxLength: number, label: string, required = false): string | null => {
    const value = (values[name] ?? "").trim().replace(/\s+/g, " ");
    if (!value) {
      if (required) fail(name, `${label} is required.`);
      return null;
    }
    if (value.length > maxLength) fail(name, `${label} must be ${maxLength} characters or fewer.`);
    return value;
  };

  const date = (name: string, label: string, { required = false, notFuture = false } = {}): Date | null => {
    const value = (values[name] ?? "").trim();
    if (!value) {
      if (required) fail(name, `${label} is required.`);
      return null;
    }
    const parsed = new Date(`${value}T00:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(parsed.getTime()) || toIsoDate(parsed) !== value) {
      fail(name, `${label} is not a valid date.`);
      return null;
    }
    if (value < "1900-01-01") fail(name, `${label} can't be before 1900.`);
    if (notFuture && value > today) fail(name, `${label} can't be in the future.`);
    return parsed;
  };

  const phone = (name: string, label: string): string | null => {
    const value = (values[name] ?? "").trim();
    if (!value) return null;
    const digits = value.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
    if (digits.length !== 10 || /[a-z]/i.test(value)) {
      fail(name, `${label} must be a 10-digit US phone number.`);
      return null;
    }
    return formatPhone(digits);
  };

  // Legal & preferred demographics
  const firstName = text("firstName", 100, "First name", true) ?? "";
  const middleName = text("middleName", 100, "Middle name");
  const lastName = text("lastName", 100, "Last name", true) ?? "";
  const preferredName = text("preferredName", 100, "Preferred name");
  const dateOfBirth = date("dateOfBirth", "Date of birth", { required: true, notFuture: true });

  const sexValue = values.administrativeSex ?? "";
  const administrativeSex: AdministrativeSex = isOneOf(SEX_LABELS, sexValue) ? sexValue : "UNKNOWN";
  if (!isOneOf(SEX_LABELS, sexValue)) fail("administrativeSex", "Choose a sex.");

  const genderIdentity = text("genderIdentity", 100, "Gender identity");
  const preferredLanguage = text("preferredLanguage", 35, "Preferred language");
  if (preferredLanguage && !LANGUAGE_PATTERN.test(preferredLanguage)) {
    fail("preferredLanguage", "Choose a language from the list.");
  }

  let ssnLast4: string | null | undefined;
  const ssnValue = (values.ssnLast4 ?? "").trim();
  if (ssnValue) {
    if (!/^\d{4}$/.test(ssnValue) || ssnValue === "0000") fail("ssnLast4", "Enter the last 4 digits of the SSN.");
    ssnLast4 = ssnValue;
  } else if (isEdit) {
    ssnLast4 = values.ssnRemove === "on" ? null : undefined;
  } else {
    ssnLast4 = null;
  }

  // Contact & US address
  const email = text("email", 254, "Email")?.toLowerCase() ?? null;
  if (email && !EMAIL_PATTERN.test(email)) fail("email", "Enter a valid email address.");
  const phoneMobile = phone("phoneMobile", "Mobile phone");
  const phoneHome = phone("phoneHome", "Home phone");

  const contactValue = values.preferredContactMethod ?? "";
  const preferredContactMethod = isOneOf(CONTACT_METHOD_LABELS, contactValue) ? contactValue : null;
  if (contactValue && !preferredContactMethod) fail("preferredContactMethod", "Choose a contact method.");
  if (preferredContactMethod === "EMAIL" && !email && !errors.email) {
    fail("email", "Add an email address to use email as the preferred contact method.");
  }
  if (preferredContactMethod === "SMS" && !phoneMobile && !errors.phoneMobile) {
    fail("phoneMobile", "Add a mobile phone to use text messages as the preferred contact method.");
  }
  if (preferredContactMethod === "PHONE" && !phoneMobile && !phoneHome && !errors.phoneMobile) {
    fail("phoneMobile", "Add a phone number to use phone calls as the preferred contact method.");
  }

  const addressLine1 = text("addressLine1", 200, "Street address");
  const addressLine2 = text("addressLine2", 200, "Apartment, suite, etc.");
  const city = text("city", 100, "City");
  const state = text("state", 2, "State")?.toUpperCase() ?? null;
  if (state && !US_STATES.includes(state)) fail("state", "Choose a state.");
  const postalCode = text("postalCode", 10, "ZIP code");
  if (postalCode && !/^\d{5}(-\d{4})?$/.test(postalCode)) fail("postalCode", "Enter a ZIP code like 75070 or 75070-1234.");
  if (addressLine1 || addressLine2 || city || state || postalCode) {
    if (!addressLine1) fail("addressLine1", "Street address is required for a complete address.");
    if (!city) fail("city", "City is required for a complete address.");
    if (!state) fail("state", "State is required for a complete address.");
    if (!postalCode) fail("postalCode", "ZIP code is required for a complete address.");
  }

  const providerValue = (values.primaryProviderId ?? "").trim();
  const primaryProviderId = providerValue && UUID_PATTERN.test(providerValue) ? providerValue.toLowerCase() : null;
  if (providerValue && !primaryProviderId) fail("primaryProviderId", "Choose a provider from the list.");

  // Preferred pharmacy
  const preferredPharmacyName = text("preferredPharmacyName", 200, "Pharmacy name");
  const preferredPharmacyNcpdpId = text("preferredPharmacyNcpdpId", 7, "NCPDP ID");
  if (preferredPharmacyNcpdpId && !/^\d{7}$/.test(preferredPharmacyNcpdpId)) {
    fail("preferredPharmacyNcpdpId", "NCPDP ID must be 7 digits.");
  }
  const preferredPharmacyPhone = phone("preferredPharmacyPhone", "Pharmacy phone");
  const preferredPharmacyAddress = text("preferredPharmacyAddress", 300, "Pharmacy address");
  if (!preferredPharmacyName && (preferredPharmacyNcpdpId || preferredPharmacyPhone || preferredPharmacyAddress)) {
    fail("preferredPharmacyName", "Pharmacy name is required.");
  }

  // Emergency contact
  const emergencyContactName = text("emergencyContactName", 200, "Contact name");
  const emergencyContactRelationship = text("emergencyContactRelationship", 50, "Relationship");
  const emergencyContactPhone = phone("emergencyContactPhone", "Contact phone");
  if (emergencyContactName && !emergencyContactPhone && !errors.emergencyContactPhone) {
    fail("emergencyContactPhone", "Add a phone number for the emergency contact.");
  }
  if (!emergencyContactName && (emergencyContactRelationship || emergencyContactPhone)) {
    fail("emergencyContactName", "Contact name is required.");
  }

  // Insurance
  const insurances: InsuranceInput[] = [];
  for (const priority of EDITABLE_PRIORITIES) {
    if (priority === "SECONDARY" && values["SECONDARY.enabled"] !== "on") continue;
    const field = (name: string) => `${priority}.${name}`;

    const typeValue = values[field("coverageType")] ?? "";
    if (!isOneOf(COVERAGE_LABELS, typeValue)) {
      fail(field("coverageType"), "Choose a coverage type.");
      continue;
    }
    const coverageType: CoverageType = typeValue;
    const setup = COVERAGE_SETUP[coverageType];
    const fieldText = (name: keyof typeof setup.fields, maxLength: number) => {
      const config = setup.fields[name];
      return config ? text(field(name), maxLength, config.label, config.required) : null;
    };
    const fieldDate = (name: keyof typeof setup.dates, notFuture = false) => {
      const config = setup.dates[name];
      return config ? date(field(name), config.label, { required: config.required, notFuture }) : null;
    };

    const payerName = fieldText("payerName", 200) ?? setup.defaultPayerName ?? "";
    const payerId = fieldText("payerId", 20);
    const planName = fieldText("planName", 200);
    let memberId = fieldText("memberId", 50);
    const groupNumber = fieldText("groupNumber", 50);

    // Original Medicare uses the MBI. Advantage plans have their own member IDs.
    if (coverageType === "MEDICARE" && memberId && payerName.toLowerCase() === "medicare") {
      memberId = memberId.replace(/[\s-]/g, "").toUpperCase();
      if (!MBI_PATTERN.test(memberId)) {
        fail(field("memberId"), "Enter an 11-character MBI, like 1EG4-TE5-MK73.");
      }
    }

    let relationshipToPatient: PolicyHolderRelationship = "SELF";
    let policyHolderName: string | null = null;
    let policyHolderDob: Date | null = null;
    if (setup.holder === "choose") {
      const relationValue = values[field("relationshipToPatient")] ?? "SELF";
      relationshipToPatient = isOneOf(RELATIONSHIP_LABELS, relationValue) ? relationValue : "SELF";
      if (relationshipToPatient !== "SELF") {
        policyHolderName = text(field("policyHolderName"), 200, "Policyholder name", true);
        policyHolderDob = date(field("policyHolderDob"), "Policyholder date of birth", {
          required: coverageType === "COMMERCIAL",
          notFuture: true,
        });
      }
    } else if (setup.holder === "employer") {
      relationshipToPatient = "OTHER";
      policyHolderName = text(field("policyHolderName"), 200, "Employer", true);
    }

    const effectiveDate = fieldDate("effectiveDate", coverageType === "WORKERS_COMP" || coverageType === "AUTO_NO_FAULT");
    const terminationDate = fieldDate("terminationDate");
    if (effectiveDate && terminationDate && terminationDate < effectiveDate) {
      fail(field("terminationDate"), "Termination date can't be before the effective date.");
    }

    insurances.push({
      priority,
      coverageType,
      payerName,
      payerId,
      planName,
      memberId,
      groupNumber,
      policyHolderName,
      policyHolderDob,
      relationshipToPatient,
      effectiveDate,
      terminationDate,
    });
  }

  const primary = insurances.find((insurance) => insurance.priority === "PRIMARY");
  const secondary = insurances.find((insurance) => insurance.priority === "SECONDARY");
  if (secondary?.coverageType === "SELF_PAY") {
    fail("SECONDARY.coverageType", "Self-Pay can only be the primary coverage.");
  } else if (secondary && primary?.coverageType === "SELF_PAY") {
    fail("SECONDARY.coverageType", "A self-pay patient can't have secondary insurance. Remove it or change the primary.");
  }

  if (Object.keys(errors).length > 0 || !dateOfBirth) return { ok: false, errors };
  return {
    ok: true,
    input: {
      isActive: isEdit ? values.isActive === "on" : true,
      firstName,
      middleName,
      lastName,
      preferredName,
      dateOfBirth,
      administrativeSex,
      genderIdentity,
      preferredLanguage,
      ssnLast4,
      email,
      phoneMobile,
      phoneHome,
      preferredContactMethod,
      addressLine1,
      addressLine2,
      city,
      state,
      postalCode,
      primaryProviderId,
      preferredPharmacyName,
      preferredPharmacyNcpdpId,
      preferredPharmacyPhone,
      preferredPharmacyAddress,
      emergencyContactName,
      emergencyContactRelationship,
      emergencyContactPhone,
      insurances,
    },
  };
}
