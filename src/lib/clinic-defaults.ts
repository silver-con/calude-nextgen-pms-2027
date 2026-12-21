// What every clinic starts with. Used by the seed for the demo clinic and by
// clinic onboarding, so both get the same permissions, roles, rooms and sample fees.

/** The software owner's organization, and the role that manages its team. */
export const PLATFORM_NAME = "NextGen Platform";
export const PLATFORM_ROLE = "Platform Super-Admin";

/** The roles of platform operators. Each one's only permission is audit.view. */
export const PLATFORM_ROLES = [
  { name: PLATFORM_ROLE, description: "Manages clinic organizations and the platform team" },
  { name: "Onboarding Specialist", description: "Sets up new clinic organizations" },
  { name: "Platform Support", description: "Helps clinic organizations" },
];

export const isPlatformRole = (name: string | null) => PLATFORM_ROLES.some((role) => role.name === name);

export const CLINIC_ADMIN_ROLE = "Clinic Admin";

export const PERMISSIONS = [
  { key: "patient.view", category: "Patients", description: "View patient demographics and charts" },
  { key: "patient.edit", category: "Patients", description: "Create and edit patient records" },
  { key: "schedule.view", category: "Scheduling", description: "View appointment schedules" },
  { key: "schedule.manage", category: "Scheduling", description: "Book, reschedule and cancel appointments" },
  {
    key: "rooming.manage",
    category: "Scheduling",
    description: "Room patients, move visits through the clinic flow and check eligibility",
  },
  { key: "clinical.record", category: "Clinical", description: "Record vitals, allergies and medications" },
  { key: "tasks.complete", category: "Clinical", description: "Start and complete clinical tasks" },
  { key: "soap.view", category: "Clinical", description: "View SOAP notes" },
  {
    key: "summary.print",
    category: "Clinical",
    description: "Print the After-Visit Summary at checkout, without opening SOAP notes",
  },
  { key: "soap.edit", category: "Clinical", description: "Create and edit SOAP notes" },
  { key: "rx.prescribe", category: "Clinical", description: "Prescribe medications" },
  { key: "billing.view", category: "Billing", description: "View claims, charges and payments" },
  { key: "billing.manage", category: "Billing", description: "Create and manage claims and payments" },
  { key: "payments.collect", category: "Billing", description: "Take front-desk payments and send payment links" },
  { key: "users.manage", category: "Admin", description: "Manage staff accounts, roles and permissions" },
  { key: "audit.view", category: "Admin", description: "View the HIPAA audit log" },
] as const;

export type PermissionKey = (typeof PERMISSIONS)[number]["key"];
type RoleName = typeof CLINIC_ADMIN_ROLE | "Provider" | "Nurse" | "Receptionist" | "Biller";

export const ROLES: { name: RoleName; description: string; permissions: readonly PermissionKey[] }[] = [
  {
    name: CLINIC_ADMIN_ROLE,
    description: "Full access to the clinic",
    permissions: PERMISSIONS.map(({ key }) => key),
  },
  {
    name: "Provider",
    description: "Clinical staff who see patients and prescribe",
    permissions: [
      "patient.view",
      "patient.edit",
      "schedule.view",
      "schedule.manage",
      "soap.view",
      "soap.edit",
      "rx.prescribe",
      "billing.view",
      "rooming.manage",
      "clinical.record",
      "tasks.complete",
    ],
  },
  {
    // Not soap.edit (writes and amends SOAP notes) or schedule.manage (books and cancels).
    name: "Nurse",
    description: "Nurse or medical assistant: rooming, vitals and clinical tasks",
    permissions: ["patient.view", "schedule.view", "rooming.manage", "clinical.record", "tasks.complete"],
  },
  {
    name: "Receptionist",
    description: "Front desk: patient check-in and scheduling",
    permissions: ["patient.view", "patient.edit", "schedule.view", "schedule.manage", "rooming.manage", "payments.collect", "summary.print"],
  },
  {
    name: "Biller",
    description: "Billing and claims",
    permissions: ["patient.view", "billing.view", "billing.manage", "payments.collect"],
  },
];

/** Every new physical location starts with these. An in-clinic visit needs a room to go past check-in. */
export const STARTER_ROOMS = [
  { name: "Exam 1", roomType: "EXAM" },
  { name: "Exam 2", roomType: "EXAM" },
  { name: "Procedure Room", roomType: "PROCEDURE" },
] as const;

/** Last number issued, so the first ones are MRN-000101, CLM-001001, LAB-001001 and RX-001001. */
export const SEQUENCES = [
  { key: "MRN", lastValue: 100 },
  { key: "CLM", lastValue: 1000 },
  { key: "LAB", lastValue: 1000 },
  { key: "RX", lastValue: 1000 },
];

/** Starter charge master, in cents. Made-up sample fees, not payer rates: each clinic must review them. */
export const FEE_SCHEDULE = [
  { cptCode: "99202", description: "New patient office visit, straightforward", standardFeeCents: 95_00 },
  { cptCode: "99203", description: "New patient office visit, low complexity", standardFeeCents: 145_00 },
  { cptCode: "99204", description: "New patient office visit, moderate complexity", standardFeeCents: 210_00 },
  { cptCode: "99205", description: "New patient office visit, high complexity", standardFeeCents: 280_00 },
  { cptCode: "99212", description: "Established patient office visit, straightforward", standardFeeCents: 75_00 },
  { cptCode: "99213", description: "Established patient office visit, low complexity", standardFeeCents: 115_00 },
  { cptCode: "99214", description: "Established patient office visit, moderate complexity", standardFeeCents: 165_00 },
  { cptCode: "99215", description: "Established patient office visit, high complexity", standardFeeCents: 225_00 },
  { cptCode: "20610", description: "Large joint injection or aspiration, without ultrasound", standardFeeCents: 140_00 },
  { cptCode: "J3301", description: "Triamcinolone acetonide injection, per 10 mg", standardFeeCents: 25_00 },
];
