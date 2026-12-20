# Light EHR - Core Foundation Architecture

## 1. Tech Stack & Rules
- **Framework:** Next.js (App Router) + TypeScript
- **Database:** PostgreSQL (Neon) with Prisma ORM
- **Core Rule:** Never delete medical or audit data (use `deletedAt` soft-deletes for clinical/admin records; never allow edits or deletes on Audit Logs).

## 2. Multi-Tenant Isolation (Organization & Clinic)
- **Organization (`Tenant`):** The top-level account (e.g., a medical group or solo practice). Every single table in the database MUST include `organizationId`.
- **Facility (`ClinicLocation`):** Physical or telehealth locations under an Organization.
- **Data Isolation Rule:** Every database query MUST filter by the logged-in user's `organizationId`. Users can never see data outside their Organization.

## 3. Clean Access Control (RBAC + Checkbox Overrides)
- **Base Roles (`Role`):** Pre-set templates per Organization (e.g., `Clinic Admin`, `Provider`, `Receptionist`, `Biller`).
- **Master Permissions (`Permission`):** Granular actions (e.g., `patient.view`, `patient.edit`, `schedule.manage`, `rx.prescribe`, `billing.view`, `audit.view`).
- **One-Click Checkbox Overrides (`UserPermissionOverride`):** 
  - Display a checkbox grid of all permissions when editing any staff member.
  - Checked by default = inherited from Base Role.
  - Admin can check/uncheck any box to `GRANT` or `REVOKE` specific access for that individual user.

## 4. Immutable HIPAA Audit Engine
- **Table (`AuditLog`):** Append-only table (no `UPDATE` or `DELETE` endpoints allowed).
- **Captured Fields:** `id`, `organizationId`, `timestamp` (UTC), `actorUserId`, `actorRole`, `action` (`VIEW`, `CREATE`, `UPDATE`, `EXPORT`, `LOGIN_SUCCESS`, `LOGIN_FAILED`, `PERMISSION_CHANGE`), `resourceType`, `resourceId`, `ipAddress`, `userAgent`, and `changes` (JSON storing `before` and `after` values).

## 5. Frictionless Local Development Auth
- **Local Dev Bypass:** When `NODE_ENV === "development"` and `DEV_AUTH_BYPASS=true` in `.env`, automatically authenticate requests as a seeded `Clinic Admin` user belonging to `Demo Clinic LLC`.
- **Role Switcher Bar (Dev Only):** Slim top banner in local development allowing one-click switching between test roles (`Clinic Admin`, `Provider`, `Receptionist`) without logging out or using MFA.
- **Production Safety:** In production, disable bypass and enforce real authentication + MFA.
