-- CreateEnum
CREATE TYPE "DeaSchedule" AS ENUM ('NON_CONTROLLED', 'SCHEDULE_II', 'SCHEDULE_III', 'SCHEDULE_IV', 'SCHEDULE_V');

-- CreateEnum
CREATE TYPE "PrescriptionStatus" AS ENUM ('DRAFT', 'SIGNED_SENT', 'PHARMACY_ACCEPTED', 'CANCELLED', 'DISCONTINUED');

-- CreateTable
CREATE TABLE "Prescription" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "rxNumber" VARCHAR(20) NOT NULL,
    "patientId" UUID NOT NULL,
    "encounterId" UUID,
    "prescriberId" UUID NOT NULL,
    "locationId" UUID NOT NULL,
    "medicationName" VARCHAR(200) NOT NULL,
    "genericName" VARCHAR(200),
    "rxNormCode" VARCHAR(20),
    "ndcCode" VARCHAR(12),
    "strength" VARCHAR(50) NOT NULL,
    "dosageForm" VARCHAR(100) NOT NULL,
    "route" "MedicationRoute" NOT NULL,
    "deaSchedule" "DeaSchedule" NOT NULL,
    "sig" VARCHAR(1000) NOT NULL,
    "quantity" DECIMAL(10,3) NOT NULL,
    "quantityUnit" VARCHAR(50) NOT NULL,
    "daysSupply" SMALLINT NOT NULL,
    "refills" SMALLINT NOT NULL DEFAULT 0,
    "dispenseAsWritten" BOOLEAN NOT NULL DEFAULT false,
    "pharmacyNotes" VARCHAR(500),
    "pharmacyName" VARCHAR(200),
    "pharmacyNcpdpId" VARCHAR(7),
    "pharmacyPhone" VARCHAR(20),
    "pharmacyAddress" VARCHAR(300),
    "status" "PrescriptionStatus" NOT NULL DEFAULT 'DRAFT',
    "allergyOverrideReason" VARCHAR(500),
    "signedAt" TIMESTAMPTZ(6),
    "signedByUserId" UUID,
    "pharmacyAcceptedAt" TIMESTAMPTZ(6),
    "cancelledAt" TIMESTAMPTZ(6),
    "cancellationReason" VARCHAR(500),
    "discontinuedAt" TIMESTAMPTZ(6),
    "discontinuationReason" VARCHAR(500),
    "patientMedicationId" UUID,
    "createdByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "Prescription_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Prescription_organizationId_patientId_createdAt_idx" ON "Prescription"("organizationId", "patientId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "Prescription_organizationId_encounterId_idx" ON "Prescription"("organizationId", "encounterId");

-- CreateIndex
CREATE INDEX "Prescription_organizationId_patientMedicationId_idx" ON "Prescription"("organizationId", "patientMedicationId");

-- CreateIndex
CREATE INDEX "Prescription_organizationId_status_createdAt_idx" ON "Prescription"("organizationId", "status", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "Prescription_organizationId_prescriberId_status_createdAt_idx" ON "Prescription"("organizationId", "prescriberId", "status", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "Prescription_organizationId_locationId_createdAt_idx" ON "Prescription"("organizationId", "locationId", "createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "Prescription_organizationId_id_key" ON "Prescription"("organizationId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Prescription_organizationId_rxNumber_key" ON "Prescription"("organizationId", "rxNumber");

-- CreateIndex
CREATE UNIQUE INDEX "PatientMedication_organizationId_patientId_id_key" ON "PatientMedication"("organizationId", "patientId", "id");

-- AddForeignKey
ALTER TABLE "Prescription" ADD CONSTRAINT "Prescription_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Prescription" ADD CONSTRAINT "Prescription_organizationId_patientId_fkey" FOREIGN KEY ("organizationId", "patientId") REFERENCES "Patient"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Prescription" ADD CONSTRAINT "Prescription_organizationId_patientId_encounterId_fkey" FOREIGN KEY ("organizationId", "patientId", "encounterId") REFERENCES "Encounter"("organizationId", "patientId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Prescription" ADD CONSTRAINT "Prescription_organizationId_prescriberId_fkey" FOREIGN KEY ("organizationId", "prescriberId") REFERENCES "User"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Prescription" ADD CONSTRAINT "Prescription_organizationId_locationId_fkey" FOREIGN KEY ("organizationId", "locationId") REFERENCES "ClinicLocation"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Prescription" ADD CONSTRAINT "Prescription_organizationId_signedByUserId_fkey" FOREIGN KEY ("organizationId", "signedByUserId") REFERENCES "User"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Prescription" ADD CONSTRAINT "Prescription_organizationId_patientId_patientMedicationId_fkey" FOREIGN KEY ("organizationId", "patientId", "patientMedicationId") REFERENCES "PatientMedication"("organizationId", "patientId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Prescription" ADD CONSTRAINT "Prescription_organizationId_createdByUserId_fkey" FOREIGN KEY ("organizationId", "createdByUserId") REFERENCES "User"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;



-- ─────────────────────────────────────────────
-- Hand-written rules (not expressible in schema.prisma)
-- ─────────────────────────────────────────────

ALTER TABLE "Prescription"
  ADD CONSTRAINT "Prescription_rxNumber_check"
    CHECK ("rxNumber" ~ '^RX-[0-9]{6,}$'),
  ADD CONSTRAINT "Prescription_required_text_check"
    CHECK ("medicationName" ~ '\S' AND "strength" ~ '\S' AND "dosageForm" ~ '\S'
           AND "sig" ~ '\S' AND "quantityUnit" ~ '\S'),
  ADD CONSTRAINT "Prescription_rxNormCode_check"
    CHECK ("rxNormCode" IS NULL OR "rxNormCode" ~ '^[0-9]{1,10}$'),
  ADD CONSTRAINT "Prescription_ndcCode_check"
    CHECK ("ndcCode" IS NULL OR "ndcCode" ~ '^[0-9]{11,12}$'),
  ADD CONSTRAINT "Prescription_pharmacyNcpdpId_check"
    CHECK ("pharmacyNcpdpId" IS NULL OR "pharmacyNcpdpId" ~ '^[0-9]{7}$'),
  ADD CONSTRAINT "Prescription_quantity_check"
    CHECK ("quantity" > 0),
  ADD CONSTRAINT "Prescription_daysSupply_check"
    CHECK ("daysSupply" BETWEEN 1 AND 365),
  -- Refill limits by DEA schedule. Applies to drafts too.
  ADD CONSTRAINT "Prescription_refills_check"
    CHECK ("refills" BETWEEN 0 AND CASE "deaSchedule"
      WHEN 'NON_CONTROLLED' THEN 99
      WHEN 'SCHEDULE_II' THEN 0
      ELSE 5
    END),
  -- A signed prescription is always signed by its prescriber, and has a
  -- pharmacy and a Clinical Profile medication.
  ADD CONSTRAINT "Prescription_signed_check"
    CHECK (CASE "status"
      WHEN 'DRAFT' THEN "signedAt" IS NULL AND "signedByUserId" IS NULL
      ELSE "signedAt" IS NOT NULL
        AND "signedByUserId" IS NOT NULL AND "signedByUserId" = "prescriberId"
        AND "pharmacyName" IS NOT NULL AND "pharmacyName" ~ '\S'
        AND "patientMedicationId" IS NOT NULL
    END),
  ADD CONSTRAINT "Prescription_pharmacyAcceptedAt_check"
    CHECK (CASE "status"
      WHEN 'DRAFT' THEN "pharmacyAcceptedAt" IS NULL
      WHEN 'SIGNED_SENT' THEN "pharmacyAcceptedAt" IS NULL
      WHEN 'PHARMACY_ACCEPTED' THEN "pharmacyAcceptedAt" IS NOT NULL
      ELSE true
    END),
  ADD CONSTRAINT "Prescription_cancelled_check"
    CHECK (("status" = 'CANCELLED') = ("cancelledAt" IS NOT NULL)
           AND ("cancellationReason" IS NULL OR "status" = 'CANCELLED')),
  ADD CONSTRAINT "Prescription_discontinued_check"
    CHECK (("status" = 'DISCONTINUED') = ("discontinuedAt" IS NOT NULL)
           AND ("discontinuationReason" IS NULL OR "status" = 'DISCONTINUED')),
  ADD CONSTRAINT "Prescription_deleted_draft_check"
    CHECK ("deletedAt" IS NULL OR "status" = 'DRAFT');

-- Status order, the checks made when signing, and the freeze after signing.
CREATE OR REPLACE FUNCTION "prescription_enforce_integrity"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  lifecycle text[] := ARRAY['status', 'pharmacyAcceptedAt', 'cancelledAt', 'cancellationReason',
                            'discontinuedAt', 'discontinuationReason', 'updatedAt'];
  medication record;
  allergy text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW."status" <> 'DRAFT' THEN
      RAISE EXCEPTION 'Prescription must be created as DRAFT'
        USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;

  IF (NEW."id", NEW."organizationId", NEW."patientId", NEW."rxNumber", NEW."createdByUserId", NEW."createdAt")
     IS DISTINCT FROM
     (OLD."id", OLD."organizationId", OLD."patientId", OLD."rxNumber", OLD."createdByUserId", OLD."createdAt") THEN
    RAISE EXCEPTION 'Prescription %: patient, Rx number and creator cannot be changed', OLD."rxNumber"
      USING ERRCODE = 'check_violation';
  END IF;

  IF OLD."status" <> 'DRAFT' THEN
    -- Signed: nothing changes except through a status change.
    IF NEW."status" = OLD."status" THEN
      IF to_jsonb(NEW) - 'updatedAt' IS DISTINCT FROM to_jsonb(OLD) - 'updatedAt' THEN
        RAISE EXCEPTION 'Prescription % is signed and cannot be changed', OLD."rxNumber"
          USING ERRCODE = 'insufficient_privilege';
      END IF;
      RETURN NEW;
    END IF;

    IF to_jsonb(NEW) - lifecycle IS DISTINCT FROM to_jsonb(OLD) - lifecycle THEN
      RAISE EXCEPTION 'Prescription % is signed and cannot be changed', OLD."rxNumber"
        USING ERRCODE = 'insufficient_privilege';
    END IF;

    IF NOT (
      (OLD."status" = 'SIGNED_SENT' AND NEW."status" IN ('PHARMACY_ACCEPTED', 'CANCELLED', 'DISCONTINUED'))
      OR (OLD."status" = 'PHARMACY_ACCEPTED' AND NEW."status" IN ('CANCELLED', 'DISCONTINUED'))
    ) THEN
      RAISE EXCEPTION 'Prescription % cannot go from % to %', OLD."rxNumber", OLD."status", NEW."status"
        USING ERRCODE = 'check_violation';
    END IF;

    IF NEW."status" <> 'PHARMACY_ACCEPTED'
       AND NEW."pharmacyAcceptedAt" IS DISTINCT FROM OLD."pharmacyAcceptedAt" THEN
      RAISE EXCEPTION 'Prescription %: the pharmacy acceptance time cannot be changed', OLD."rxNumber"
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW."status" = 'DRAFT' THEN
    RETURN NEW;
  END IF;

  IF NEW."status" <> 'SIGNED_SENT' THEN
    RAISE EXCEPTION 'Prescription % must be signed first', OLD."rxNumber"
      USING ERRCODE = 'check_violation';
  END IF;

  -- Signing. The patient row lock (also taken by the NKDA trigger and the
  -- app's clinical saves) keeps a new allergy from slipping in meanwhile.
  PERFORM 1 FROM "Patient"
    WHERE "organizationId" = NEW."organizationId" AND "id" = NEW."patientId"
    FOR UPDATE;

  -- A missing medication is left to the CHECK and the foreign key.
  SELECT "status", "deletedAt" INTO medication
    FROM "PatientMedication"
    WHERE "organizationId" = NEW."organizationId" AND "patientId" = NEW."patientId"
      AND "id" = NEW."patientMedicationId"
    FOR SHARE;
  IF FOUND AND (medication."status" <> 'ACTIVE' OR medication."deletedAt" IS NOT NULL) THEN
    RAISE EXCEPTION 'Prescription %: the linked medication is not active', OLD."rxNumber"
      USING ERRCODE = 'check_violation';
  END IF;

  -- Matches the allergy's name or RxNorm code only. Drug families (penicillin
  -- and amoxicillin) are the app's job.
  IF NEW."allergyOverrideReason" IS NULL OR NEW."allergyOverrideReason" !~ '\S' THEN
    SELECT "substanceName" INTO allergy
      FROM "PatientAllergy"
      WHERE "organizationId" = NEW."organizationId"
        AND "patientId" = NEW."patientId"
        AND "status" = 'ACTIVE'
        AND "deletedAt" IS NULL
        AND ("rxNormCode" = NEW."rxNormCode"
             OR strpos(lower(concat_ws(' | ', NEW."medicationName", NEW."genericName")),
                       lower(btrim("substanceName"))) > 0)
      LIMIT 1;
    IF FOUND THEN
      RAISE EXCEPTION 'Prescription %: the patient has an active allergy to %; an override reason is required',
        OLD."rxNumber", allergy
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER "Prescription_enforce_integrity"
  BEFORE INSERT OR UPDATE ON "Prescription"
  FOR EACH ROW
  EXECUTE FUNCTION "prescription_enforce_integrity"();

-- Soft-delete only: block hard DELETE and TRUNCATE (function from the
-- patient_registry migration).
CREATE TRIGGER "Prescription_block_delete"
  BEFORE DELETE ON "Prescription" FOR EACH ROW EXECUTE FUNCTION "block_hard_delete"();
CREATE TRIGGER "Prescription_block_truncate"
  BEFORE TRUNCATE ON "Prescription" FOR EACH STATEMENT EXECUTE FUNCTION "block_hard_delete"();
