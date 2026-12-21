// Checks the platform admin forms before they reach the database.
import { asUuid, line } from "./appointment-input";
import type { ClinicalErrors } from "./clinical-format";
import type { Parsed } from "./clinical-input";
import { TIME_ZONES } from "./location-format";
import { isNpi } from "./location-input";
import { US_STATES } from "./patient-format";

export type NewClinicInput = {
  clinic: { name: string; npi: string; taxId: string; timezone: string };
  location: {
    name: string;
    addressLine1: string;
    addressLine2: string | null;
    city: string;
    state: string;
    postalCode: string;
  };
  admin: { firstName: string; lastName: string; email: string };
};

export type OperatorDetailsInput = { firstName: string; lastName: string; roleId: string; isActive: boolean };
export type NewOperatorInput = {
  firstName: string;
  lastName: string;
  /** Always lowercase. */
  email: string;
  roleId: string;
};

/** Reads required text fields, adding a message to `errors` for each bad one. */
function textReader(formData: FormData, errors: ClinicalErrors) {
  return (name: string, label: string, max: number) => {
    const value = line(formData.get(name)) ?? "";
    if (!value) errors[name] = `${label} is required.`;
    else if (value.length > max) errors[name] = `${label} must be ${max} characters or fewer.`;
    return value;
  };
}

function parseEmail(text: ReturnType<typeof textReader>, label: string, errors: ClinicalErrors) {
  // Emails are stored in lowercase.
  const email = text("email", label, 254).toLowerCase();
  if (email && !errors.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = "Enter a valid email address.";
  return email;
}

function parseOperatorBasics(formData: FormData, errors: ClinicalErrors) {
  const text = textReader(formData, errors);
  const firstName = text("firstName", "First name", 100);
  const lastName = text("lastName", "Last name", 100);
  const roleId = asUuid(formData.get("roleId")) ?? "";
  if (!roleId) errors.roleId = "Choose a role.";
  return { firstName, lastName, roleId };
}

export function parseNewOperator(formData: FormData): Parsed<NewOperatorInput> {
  const errors: ClinicalErrors = {};
  const basics = parseOperatorBasics(formData, errors);
  const email = parseEmail(textReader(formData, errors), "Work email", errors);
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, input: { ...basics, email } };
}

export function parseOperatorDetails(formData: FormData): Parsed<OperatorDetailsInput> {
  const errors: ClinicalErrors = {};
  const basics = parseOperatorBasics(formData, errors);
  const status = formData.get("status");
  if (status !== "active" && status !== "deactivated") errors.status = "Choose a status.";
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, input: { ...basics, isActive: status === "active" } };
}

export function parseNewClinic(formData: FormData): Parsed<NewClinicInput> {
  const errors: ClinicalErrors = {};
  const text = textReader(formData, errors);

  const name = text("name", "Organization name", 200);
  const npi = text("npi", "NPI", 200);
  if (npi && !isNpi(npi)) errors.npi = "Enter a valid 10-digit NPI. The last digit is a check digit.";
  const taxIdText = text("taxId", "Tax ID", 200);
  const digits = /^\d{2}-?\d{7}$/.test(taxIdText) ? taxIdText.replace("-", "") : "";
  if (taxIdText && !digits) errors.taxId = "Enter a 9-digit EIN like 12-3456789.";
  const timezone = line(formData.get("timezone")) ?? "";
  if (!Object.hasOwn(TIME_ZONES, timezone)) errors.timezone = "Choose a time zone.";

  const locationName = text("locationName", "Location name", 200);
  const addressLine1 = text("addressLine1", "Street address", 200);
  const addressLine2 = line(formData.get("addressLine2"));
  if (addressLine2 && addressLine2.length > 200) errors.addressLine2 = "Suite or unit must be 200 characters or fewer.";
  const city = text("city", "City", 100);
  const state = line(formData.get("state")) ?? "";
  if (!US_STATES.includes(state)) errors.state = "Choose a state.";
  const postalCode = text("postalCode", "ZIP code", 200);
  if (postalCode && !/^\d{5}(-\d{4})?$/.test(postalCode)) {
    errors.postalCode = "Enter a ZIP code like 75070 or 75070-1234.";
  }

  const firstName = text("firstName", "First name", 100);
  const lastName = text("lastName", "Last name", 100);
  const email = parseEmail(text, "Email", errors);

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    input: {
      clinic: { name, npi, taxId: `${digits.slice(0, 2)}-${digits.slice(2)}`, timezone },
      location: { name: locationName, addressLine1, addressLine2, city, state, postalCode },
      admin: { firstName, lastName, email },
    },
  };
}
