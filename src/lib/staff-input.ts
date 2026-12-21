// Checks the staff forms before they reach the database.
import { asUuid, line } from "./appointment-input";
import type { ClinicalErrors } from "./clinical-format";
import type { Parsed } from "./clinical-input";

/** What the location picker holds: every location, or `assigned` ones with a default. */
export type LocationChoice = { all: boolean; assigned: string[]; defaultId: string | null };

export type NewStaffInput = {
  firstName: string;
  lastName: string;
  /** Always lowercase. */
  email: string;
  roleId: string;
  locations: LocationChoice;
};
export type StaffDetailsInput = { firstName: string; lastName: string; roleId: string; isActive: boolean };

function parseBasics(formData: FormData, errors: ClinicalErrors) {
  const text = (name: string, label: string, max: number) => {
    const value = line(formData.get(name)) ?? "";
    if (!value) errors[name] = `${label} is required.`;
    else if (value.length > max) errors[name] = `${label} must be ${max} characters or fewer.`;
    return value;
  };
  const firstName = text("firstName", "First name", 100);
  const lastName = text("lastName", "Last name", 100);
  const roleId = asUuid(formData.get("roleId")) ?? "";
  if (!roleId) errors.roleId = "Choose a base role.";
  return { firstName, lastName, roleId, text };
}

/** `choice` comes from the browser, so its runtime types are checked too. */
function parseLocations(choice: unknown, errors: ClinicalErrors): LocationChoice {
  const { all, assigned, defaultId } = (choice ?? {}) as Partial<Record<keyof LocationChoice, unknown>>;
  if (all === true) return { all: true, assigned: [], defaultId: null };
  const ids = Array.isArray(assigned) ? [...new Set(assigned.map(asUuid))] : [];
  const chosen = ids.filter((id) => id !== null);
  const fallback = asUuid(defaultId);
  if (all !== false || chosen.length !== ids.length) errors.locations = "Choose active locations from the list.";
  else if (chosen.length === 0) errors.locations = "Choose at least one location.";
  else if (!fallback || !chosen.includes(fallback)) errors.locations = "Choose which location is the default.";
  return { all: false, assigned: chosen, defaultId: fallback };
}

export function parseNewStaff(formData: FormData, choice: unknown): Parsed<NewStaffInput> {
  const errors: ClinicalErrors = {};
  const { text, ...basics } = parseBasics(formData, errors);
  // Emails are stored in lowercase.
  const email = text("email", "Work email", 254).toLowerCase();
  if (email && !errors.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = "Enter a valid email address.";
  const locations = parseLocations(choice, errors);
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, input: { ...basics, email, locations } };
}

export function parseStaffDetails(formData: FormData): Parsed<StaffDetailsInput> {
  const errors: ClinicalErrors = {};
  const { firstName, lastName, roleId } = parseBasics(formData, errors);
  const status = formData.get("status");
  if (status !== "active" && status !== "deactivated") errors.status = "Choose a status.";
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, input: { firstName, lastName, roleId, isActive: status === "active" } };
}
