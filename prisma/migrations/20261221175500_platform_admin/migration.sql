-- AlterTable
ALTER TABLE "Organization" ADD COLUMN     "isPlatform" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "isPlatformAdmin" BOOLEAN NOT NULL DEFAULT false;

-- ─────────────────────────────────────────────
-- Hand-written rules (not expressible in schema.prisma)
-- ─────────────────────────────────────────────

-- One platform organization at most, never suspended or deleted.
CREATE UNIQUE INDEX "Organization_one_platform_key" ON "Organization" ("isPlatform") WHERE "isPlatform";
ALTER TABLE "Organization"
  ADD CONSTRAINT "Organization_platform_active_check"
    CHECK (NOT "isPlatform" OR ("isActive" AND "deletedAt" IS NULL));

-- A clinic cannot become the platform organization, or the reverse.
CREATE FUNCTION "organization_block_platform_change"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."isPlatform" IS DISTINCT FROM OLD."isPlatform" THEN
    RAISE EXCEPTION 'isPlatform cannot be changed after the organization is created'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'Organization_platform_fixed';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "Organization_platform_fixed"
  BEFORE UPDATE ON "Organization"
  FOR EACH ROW EXECUTE FUNCTION "organization_block_platform_change"();

-- Platform admins exist only in the platform organization.
CREATE FUNCTION "user_check_platform_admin"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."isPlatformAdmin" AND NOT EXISTS (
    SELECT 1 FROM "Organization" WHERE "id" = NEW."organizationId" AND "isPlatform") THEN
    RAISE EXCEPTION 'Only users of the platform organization can be platform admins'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'User_platform_admin_organization';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "User_platform_admin_organization"
  BEFORE INSERT OR UPDATE ON "User"
  FOR EACH ROW EXECUTE FUNCTION "user_check_platform_admin"();

-- HIPAA separation: the platform organization never holds patients. Every
-- other clinical or billing record belongs to a patient, so none can exist.
CREATE FUNCTION "patient_block_platform_organization"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM "Organization" WHERE "id" = NEW."organizationId" AND "isPlatform") THEN
    RAISE EXCEPTION 'The platform organization cannot hold patients'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'Patient_not_in_platform_organization';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "Patient_not_in_platform_organization"
  BEFORE INSERT OR UPDATE ON "Patient"
  FOR EACH ROW EXECUTE FUNCTION "patient_block_platform_organization"();
