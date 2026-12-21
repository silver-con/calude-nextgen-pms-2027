-- CreateEnum
CREATE TYPE "EligibilityStatus" AS ENUM ('VERIFIED', 'SELF_PAY');

-- AlterTable
ALTER TABLE "Appointment" ADD COLUMN     "eligibilityCheckedAt" TIMESTAMPTZ(6),
ADD COLUMN     "eligibilityCheckedByUserId" UUID,
ADD COLUMN     "eligibilityStatus" "EligibilityStatus";

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_organizationId_eligibilityCheckedByUserId_fkey" FOREIGN KEY ("organizationId", "eligibilityCheckedByUserId") REFERENCES "User"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ─────────────────────────────────────────────
-- Hand-written rules (not expressible in schema.prisma)
-- ─────────────────────────────────────────────

ALTER TABLE "Appointment"
  ADD CONSTRAINT "Appointment_eligibility_check"
    CHECK (("eligibilityStatus" IS NULL) = ("eligibilityCheckedAt" IS NULL)
       AND ("eligibilityStatus" IS NULL) = ("eligibilityCheckedByUserId" IS NULL));

-- The front desk clears an in-clinic patient (coverage and any payment due)
-- before checking them in. Checked only at the moment of check-in, so visits
-- checked in before this rule existed stay as they are. Telehealth visits are
-- cleared before they are confirmed instead.
CREATE OR REPLACE FUNCTION "appointment_require_clearance"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW."checkedInAt" IS NULL OR NEW."eligibilityStatus" IS NOT NULL THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF OLD."checkedInAt" IS NOT NULL THEN
      RETURN NEW;
    END IF;
  END IF;
  IF NEW."visitType" = 'TELEHEALTH' OR EXISTS (
    SELECT 1 FROM "ClinicLocation"
    WHERE "organizationId" = NEW."organizationId" AND "id" = NEW."locationId" AND "type" = 'TELEHEALTH'
  ) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Appointment % cannot be checked in before eligibility is checked', NEW."id"
    USING ERRCODE = 'check_violation';
END;
$$;

CREATE TRIGGER "Appointment_require_clearance"
  BEFORE INSERT OR UPDATE ON "Appointment"
  FOR EACH ROW EXECUTE FUNCTION "appointment_require_clearance"();
