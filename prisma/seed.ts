// Demo data for local development. Run with: npx prisma db seed
//
// Safe to run repeatedly: missing rows are created and nothing is deleted.
// Existing rows are left as they are, except permission labels, which are kept
// in sync with this file. Everything runs in one transaction, so a failed run
// leaves nothing behind. All people and identifiers are fictional.
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../app/generated/prisma/client";
import type { Prisma } from "../app/generated/prisma/client";

const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

const ORGANIZATION = {
  name: "Demo Clinic LLC",
  // Standard documentation example NPI (valid check digit), not a real clinic.
  npi: "1234567893",
  taxId: "12-3456789",
  timezone: "America/Chicago",
};

const LOCATION = {
  name: "Main Clinic - McKinney",
  type: "PHYSICAL",
  addressLine1: "2100 W Virginia Pkwy, Suite 200",
  city: "McKinney",
  state: "TX",
  postalCode: "75070",
  phone: "(972) 555-0100",
} as const;

const PERMISSIONS = [
  { key: "patient.view", category: "Patients", description: "View patient demographics and charts" },
  { key: "patient.edit", category: "Patients", description: "Create and edit patient records" },
  { key: "schedule.view", category: "Scheduling", description: "View appointment schedules" },
  { key: "schedule.manage", category: "Scheduling", description: "Book, reschedule and cancel appointments" },
  { key: "soap.view", category: "Clinical", description: "View SOAP notes" },
  { key: "soap.edit", category: "Clinical", description: "Create and edit SOAP notes" },
  { key: "rx.prescribe", category: "Clinical", description: "Prescribe medications" },
  { key: "billing.view", category: "Billing", description: "View claims, charges and payments" },
  { key: "billing.manage", category: "Billing", description: "Create and manage claims and payments" },
  { key: "users.manage", category: "Admin", description: "Manage staff accounts, roles and permissions" },
  { key: "audit.view", category: "Admin", description: "View the HIPAA audit log" },
] as const;

type PermissionKey = (typeof PERMISSIONS)[number]["key"];

const ROLES: {
  name: string;
  description: string;
  permissions: readonly PermissionKey[];
  user: { firstName: string; lastName: string; email: string };
}[] = [
  {
    name: "Clinic Admin",
    description: "Full access to the clinic",
    permissions: PERMISSIONS.map((p) => p.key),
    user: { firstName: "Maria", lastName: "Gonzalez", email: "maria.gonzalez@democlinic.local" },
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
    ],
    user: { firstName: "James", lastName: "Patel", email: "james.patel@democlinic.local" },
  },
  {
    name: "Receptionist",
    description: "Front desk: patient check-in and scheduling",
    permissions: ["patient.view", "patient.edit", "schedule.view", "schedule.manage"],
    user: { firstName: "Emily", lastName: "Carter", email: "emily.carter@democlinic.local" },
  },
  {
    name: "Biller",
    description: "Billing and claims",
    permissions: ["patient.view", "billing.view", "billing.manage"],
    user: { firstName: "David", lastName: "Nguyen", email: "david.nguyen@democlinic.local" },
  },
];

// Test patients. Names, member IDs, phone numbers (555-01xx) and NCPDP IDs are
// fictional. Payer names and EDI payer IDs are real so claims work can use
// them later; the Medicare MBI is the example published by CMS.
// ssnLast4Encrypted is left empty until the encryption helper exists.
type SeedPatient = Omit<Prisma.PatientUncheckedCreateInput, "organizationId" | "mrn" | "primaryProviderId"> & {
  dateOfBirth: Date;
  primaryProviderRole?: string;
  insurances: Prisma.PatientInsuranceUncheckedCreateWithoutPatientInput[];
};

const date = (iso: string) => new Date(`${iso}T00:00:00Z`);

const PATIENTS: SeedPatient[] = [
  {
    firstName: "Robert",
    middleName: "Allen",
    lastName: "Thompson",
    preferredName: "Bob",
    dateOfBirth: date("1958-03-14"),
    administrativeSex: "MALE",
    preferredLanguage: "en",
    email: "bob.thompson@example.com",
    phoneMobile: "(972) 555-0141",
    phoneHome: "(972) 555-0142",
    preferredContactMethod: "PHONE",
    addressLine1: "4817 Stonebridge Dr",
    city: "McKinney",
    state: "TX",
    postalCode: "75070",
    primaryProviderRole: "Provider",
    preferredPharmacyName: "CVS Pharmacy - Eldorado Pkwy",
    preferredPharmacyNcpdpId: "4598213",
    preferredPharmacyPhone: "(972) 555-0177",
    preferredPharmacyAddress: "3001 W Eldorado Pkwy, McKinney, TX 75070",
    emergencyContactName: "Linda Thompson",
    emergencyContactRelationship: "Spouse",
    emergencyContactPhone: "(972) 555-0143",
    insurances: [
      {
        priority: "PRIMARY",
        coverageType: "MEDICARE",
        payerName: "Novitas Solutions - Medicare Part B (JH, Texas)",
        payerId: "04412",
        planName: "Original Medicare Part B",
        memberId: "1EG4TE5MK72",
        relationshipToPatient: "SELF",
        effectiveDate: date("2023-03-01"),
      },
      {
        priority: "SECONDARY",
        coverageType: "COMMERCIAL",
        payerName: "AARP Medicare Supplement (UnitedHealthcare)",
        payerId: "36273",
        planName: "Medicare Supplement Plan G",
        memberId: "AARP3381045927",
        relationshipToPatient: "SELF",
        effectiveDate: date("2023-03-01"),
      },
    ],
  },
  {
    firstName: "Sofia",
    middleName: "Isabel",
    lastName: "Ramirez",
    preferredName: "Sofi",
    dateOfBirth: date("1987-09-22"),
    administrativeSex: "FEMALE",
    genderIdentity: "Female",
    preferredLanguage: "es",
    email: "sofia.ramirez@example.com",
    phoneMobile: "(469) 555-0128",
    preferredContactMethod: "SMS",
    addressLine1: "912 Hidden Creek Ln",
    addressLine2: "Apt 3B",
    city: "Allen",
    state: "TX",
    postalCode: "75013",
    primaryProviderRole: "Provider",
    preferredPharmacyName: "Walgreens - Stacy Rd",
    preferredPharmacyNcpdpId: "4587760",
    preferredPharmacyPhone: "(469) 555-0182",
    preferredPharmacyAddress: "190 E Stacy Rd, Allen, TX 75002",
    emergencyContactName: "Miguel Ramirez",
    emergencyContactRelationship: "Spouse",
    emergencyContactPhone: "(469) 555-0129",
    insurances: [
      {
        priority: "PRIMARY",
        coverageType: "COMMERCIAL",
        payerName: "Blue Cross Blue Shield of Texas",
        payerId: "84980",
        planName: "Blue Choice PPO",
        memberId: "XOJ847215936",
        groupNumber: "TX0193847",
        relationshipToPatient: "SELF",
        effectiveDate: date("2025-01-01"),
      },
      {
        // Spouse's employer plan covers her as a dependent.
        priority: "SECONDARY",
        coverageType: "COMMERCIAL",
        payerName: "Aetna",
        payerId: "60054",
        planName: "Aetna Open Access Managed Choice",
        memberId: "W284619730",
        groupNumber: "0882214-010",
        policyHolderName: "Miguel A Ramirez",
        policyHolderDob: date("1985-01-10"),
        relationshipToPatient: "SPOUSE",
        effectiveDate: date("2024-07-01"),
      },
    ],
  },
  {
    firstName: "Ethan",
    middleName: "Michael",
    lastName: "Brooks",
    dateOfBirth: date("2012-06-05"),
    administrativeSex: "MALE",
    preferredLanguage: "en",
    phoneMobile: "(214) 555-0163",
    preferredContactMethod: "PHONE",
    addressLine1: "2205 Wilmeth Rd",
    city: "McKinney",
    state: "TX",
    postalCode: "75071-2234",
    primaryProviderRole: "Provider",
    preferredPharmacyName: "Kroger Pharmacy - Hardin Blvd",
    preferredPharmacyNcpdpId: "4571094",
    preferredPharmacyPhone: "(214) 555-0188",
    preferredPharmacyAddress: "6151 Hardin Blvd, McKinney, TX 75071",
    emergencyContactName: "Karen Brooks",
    emergencyContactRelationship: "Mother",
    emergencyContactPhone: "(214) 555-0164",
    // Covered by both parents. Birthday rule: the parent whose birthday comes
    // first in the year (father, April) is primary; the mother (November) is
    // secondary.
    insurances: [
      {
        priority: "PRIMARY",
        coverageType: "COMMERCIAL",
        payerName: "Cigna Healthcare",
        payerId: "62308",
        planName: "Cigna Open Access Plus",
        memberId: "U73390518",
        groupNumber: "3340127",
        policyHolderName: "Mark D Brooks",
        policyHolderDob: date("1979-04-18"),
        relationshipToPatient: "CHILD",
        effectiveDate: date("2022-01-01"),
      },
      {
        priority: "SECONDARY",
        coverageType: "COMMERCIAL",
        payerName: "UnitedHealthcare",
        payerId: "87726",
        planName: "UnitedHealthcare Choice Plus",
        memberId: "918273645",
        groupNumber: "705512",
        policyHolderName: "Karen L Brooks",
        policyHolderDob: date("1980-11-30"),
        relationshipToPatient: "CHILD",
        effectiveDate: date("2023-01-01"),
      },
    ],
  },
];

function getLocalDatabaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set.");
  if (process.env.NODE_ENV === "production" || !LOCAL_HOSTS.includes(new URL(url).hostname)) {
    throw new Error("Refusing to seed: demo data is for a local development database only.");
  }
  return url;
}

function getOrThrow<T>(map: Map<string, T>, key: string): T {
  const value = map.get(key);
  if (value === undefined) throw new Error(`Seed data is missing "${key}".`);
  return value;
}

async function seed(prisma: PrismaClient) {
  return prisma.$transaction(
    async (tx) => {
      const { id: organizationId } = await tx.organization.upsert({
        where: { npi: ORGANIZATION.npi },
        create: ORGANIZATION,
        update: {},
      });

      await tx.clinicLocation.upsert({
        where: { organizationId_name: { organizationId, name: LOCATION.name } },
        create: { ...LOCATION, organizationId },
        update: {},
      });

      const permissionIds = new Map<string, string>();
      for (const permission of PERMISSIONS) {
        const { id } = await tx.permission.upsert({
          where: { organizationId_key: { organizationId, key: permission.key } },
          create: { ...permission, organizationId },
          update: { category: permission.category, description: permission.description },
        });
        permissionIds.set(permission.key, id);
      }

      const userIds = new Map<string, string>();
      for (const { name, description, permissions, user } of ROLES) {
        const { id: roleId } = await tx.role.upsert({
          where: { organizationId_name: { organizationId, name } },
          create: { organizationId, name, description, isSystem: true },
          update: {},
        });

        await tx.rolePermission.createMany({
          data: permissions.map((key) => ({
            organizationId,
            roleId,
            permissionId: getOrThrow(permissionIds, key),
          })),
          skipDuplicates: true,
        });

        const { id: userId } = await tx.user.upsert({
          where: { email: user.email, organizationId },
          create: { ...user, organizationId, roleId },
          update: {},
        });
        userIds.set(name, userId);
      }

      // Sample override: the Receptionist can also view billing. The audit row
      // is written only when the override is created, because AuditLog is
      // append-only and a repeat run changes nothing.
      const adminId = getOrThrow(userIds, "Clinic Admin");
      const userId = getOrThrow(userIds, "Receptionist");
      const permissionId = getOrThrow(permissionIds, "billing.view");

      const existing = await tx.userPermissionOverride.findUnique({
        where: { organizationId_userId_permissionId: { organizationId, userId, permissionId } },
      });
      if (!existing) {
        const override = await tx.userPermissionOverride.create({
          data: {
            organizationId,
            userId,
            permissionId,
            effect: "GRANT",
            reason: "Front desk collects copays and needs to see patient balances",
            changedByUserId: adminId,
          },
        });
        await tx.auditLog.create({
          data: {
            organizationId,
            actorUserId: adminId,
            actorRole: "Clinic Admin",
            action: "PERMISSION_CHANGE",
            resourceType: "UserPermissionOverride",
            resourceId: override.id,
            userAgent: "prisma-seed",
            changes: {
              before: {
                userId,
                permission: "billing.view",
                effect: null,
                inheritedFromRole: false,
              },
              after: {
                userId,
                permission: "billing.view",
                effect: override.effect,
                reason: override.reason,
              },
            },
          },
        });
      }

      // Test patients. A patient is matched by name and date of birth, so a
      // repeat run creates nothing. MRNs come from the per-organization
      // counter in the same transaction, as the app will do.
      for (const { primaryProviderRole, insurances, ...patient } of PATIENTS) {
        const found = await tx.patient.findFirst({
          where: {
            organizationId,
            firstName: patient.firstName,
            lastName: patient.lastName,
            dateOfBirth: patient.dateOfBirth,
          },
        });
        if (found) continue;

        const { lastValue } = await tx.organizationSequence.upsert({
          where: { organizationId_key: { organizationId, key: "MRN" } },
          create: { organizationId, key: "MRN", lastValue: 101 },
          update: { lastValue: { increment: 1 } },
        });
        const created = await tx.patient.create({
          data: {
            ...patient,
            organizationId,
            mrn: `MRN-${String(lastValue).padStart(6, "0")}`,
            primaryProviderId: primaryProviderRole ? getOrThrow(userIds, primaryProviderRole) : null,
            // organizationId comes from the patient through the composite FK.
            insurances: { create: insurances },
          },
          include: { insurances: true },
        });

        await tx.auditLog.create({
          data: {
            organizationId,
            actorUserId: adminId,
            actorRole: "Clinic Admin",
            action: "CREATE",
            resourceType: "Patient",
            resourceId: created.id,
            userAgent: "prisma-seed",
            changes: {
              before: null,
              after: {
                mrn: created.mrn,
                firstName: created.firstName,
                lastName: created.lastName,
                insurances: created.insurances.map((policy) => ({
                  id: policy.id,
                  priority: policy.priority,
                  payerName: policy.payerName,
                })),
              },
            },
          },
        });
      }

      const where = { organizationId };
      return {
        organizations: await tx.organization.count({ where: { id: organizationId } }),
        locations: await tx.clinicLocation.count({ where }),
        permissions: await tx.permission.count({ where }),
        roles: await tx.role.count({ where }),
        rolePermissions: await tx.rolePermission.count({ where }),
        users: await tx.user.count({ where }),
        overrides: await tx.userPermissionOverride.count({ where }),
        patients: await tx.patient.count({ where }),
        patientInsurances: await tx.patientInsurance.count({ where }),
        auditLogs: await tx.auditLog.count({ where }),
      };
    },
    { timeout: 30_000 },
  );
}

async function main() {
  // UTC session, as in src/lib/prisma.ts, so that times are stored correctly.
  const adapter = new PrismaPg({ connectionString: getLocalDatabaseUrl(), options: "-c timezone=UTC" });
  const prisma = new PrismaClient({ adapter });
  try {
    console.log(`Seeded ${ORGANIZATION.name}. Row counts:`);
    console.table(await seed(prisma));
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
