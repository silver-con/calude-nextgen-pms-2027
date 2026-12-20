# NextGen PMS 2027 - Build Progress

- [x] Initial project scaffolding, Prisma setup, and docs initialized.
- [x] Isolated local PostgreSQL database configured (`nextgen_pms_2027` on `localhost:5432`).
- [x] Local dev server configured to run on port `3001`.
- [x] Local Git repository configured (`main` branch).
- [x] Restricted database user configured (`nextgen_pms_app`: `NOSUPERUSER`, `NOCREATEDB`, `NOCREATEROLE`; privileges granted only on `nextgen_pms_2027`).
- [x] Dedicated Prisma shadow database configured (`nextgen_pms_2027_shadow`, via `SHADOW_DATABASE_URL` in `.env` and `prisma7.config.ts`).
- [x] Foundation Prisma schema: multi-tenancy (`Organization`, `ClinicLocation`), access control (`User`, `Role`, `Permission`, `RolePermission`, `UserPermissionOverride` with GRANT/REVOKE), and HIPAA `AuditLog`. Composite `(organizationId, id)` foreign keys block cross-tenant links.
- [x] Initial migration `20261220193000_init` applied to `nextgen_pms_2027`, including a PostgreSQL trigger that blocks UPDATE, DELETE and TRUNCATE on `AuditLog` (append-only) plus revoked modify privileges.
- [x] Prisma client generated (`app/generated/prisma`).
- [x] Idempotent seed (`prisma/seed.ts`, `npx prisma db seed`): `Demo Clinic LLC` + `Main Clinic - McKinney`, 11 permissions in 5 categories, 4 system roles (Clinic Admin, Provider, Receptionist, Biller), 4 staff users, and a sample `GRANT billing.view` override for the Receptionist with its `PERMISSION_CHANGE` audit entry.
- [x] Backend helpers: Prisma client singleton (`src/lib/prisma.ts`), dev auth bypass + effective permissions + `requirePermission` (`src/lib/auth.ts`), and append-only audit writer (`src/lib/audit.ts`).
- [x] **Phase 1 complete: Database & Core Auth/Audit Helpers.**
