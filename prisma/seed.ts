// Demo data for local development. Run with: npx prisma db seed
//
// Safe to run repeatedly: missing rows are created and nothing is deleted.
// Existing rows are left as they are, except permission labels, which are kept
// in sync with this file. Everything runs in one transaction, so a failed run
// leaves nothing behind. All people and identifiers are fictional.
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../app/generated/prisma/client";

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

      const where = { organizationId };
      return {
        organizations: await tx.organization.count({ where: { id: organizationId } }),
        locations: await tx.clinicLocation.count({ where }),
        permissions: await tx.permission.count({ where }),
        roles: await tx.role.count({ where }),
        rolePermissions: await tx.rolePermission.count({ where }),
        users: await tx.user.count({ where }),
        overrides: await tx.userPermissionOverride.count({ where }),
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
