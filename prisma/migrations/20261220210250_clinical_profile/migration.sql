-- CreateEnum
CREATE TYPE "AllergenType" AS ENUM ('MEDICATION', 'FOOD', 'ENVIRONMENTAL', 'OTHER');

-- CreateEnum
CREATE TYPE "AllergySeverity" AS ENUM ('MILD', 'MODERATE', 'SEVERE', 'LIFE_THREATENING');

-- CreateEnum
CREATE TYPE "AllergyStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'RESOLVED');

-- CreateEnum
CREATE TYPE "ProblemStatus" AS ENUM ('ACTIVE', 'CHRONIC', 'RESOLVED', 'RULE_OUT');

-- CreateEnum
CREATE TYPE "MedicationRoute" AS ENUM ('ORAL', 'TOPICAL', 'INJECTION', 'INHALATION', 'OTHER');

-- CreateEnum
CREATE TYPE "MedicationStatus" AS ENUM ('ACTIVE', 'DISCONTINUED', 'COMPLETED', 'ON_HOLD');

-- AlterTable
ALTER TABLE "Patient" ADD COLUMN     "nkdaRecordedAt" TIMESTAMPTZ(6),
ADD COLUMN     "nkdaRecordedByUserId" UUID;

-- CreateTable
CREATE TABLE "PatientAllergy" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "allergenType" "AllergenType" NOT NULL,
    "substanceName" VARCHAR(200) NOT NULL,
    "rxNormCode" VARCHAR(20),
    "reaction" VARCHAR(500),
    "severity" "AllergySeverity",
    "status" "AllergyStatus" NOT NULL DEFAULT 'ACTIVE',
    "onsetDate" DATE,
    "recordedByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "PatientAllergy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PatientProblem" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "icd10Code" VARCHAR(8) NOT NULL,
    "description" VARCHAR(300) NOT NULL,
    "status" "ProblemStatus" NOT NULL DEFAULT 'ACTIVE',
    "onsetDate" DATE,
    "resolvedDate" DATE,
    "notes" VARCHAR(2000),
    "recordedByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "PatientProblem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PatientMedication" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "medicationName" VARCHAR(200) NOT NULL,
    "rxNormCode" VARCHAR(20),
    "dosage" VARCHAR(50),
    "route" "MedicationRoute",
    "frequency" VARCHAR(100),
    "sig" VARCHAR(1000),
    "status" "MedicationStatus" NOT NULL DEFAULT 'ACTIVE',
    "startDate" DATE,
    "endDate" DATE,
    "prescribedByName" VARCHAR(200),
    "recordedByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "PatientMedication_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PatientVital" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "recordedAt" TIMESTAMPTZ(6) NOT NULL,
    "recordedByUserId" UUID NOT NULL,
    "heightInches" DECIMAL(5,2),
    "weightLbs" DECIMAL(6,2),
    "bmi" DECIMAL(4,1),
    "bpSystolic" SMALLINT,
    "bpDiastolic" SMALLINT,
    "heartRate" SMALLINT,
    "respiratoryRate" SMALLINT,
    "tempFahrenheit" DECIMAL(4,1),
    "spo2Percent" SMALLINT,
    "painScore" SMALLINT,
    "notes" VARCHAR(1000),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "PatientVital_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PatientAllergy_organizationId_patientId_status_idx" ON "PatientAllergy"("organizationId", "patientId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "PatientAllergy_organizationId_id_key" ON "PatientAllergy"("organizationId", "id");

-- CreateIndex
CREATE INDEX "PatientProblem_organizationId_patientId_status_idx" ON "PatientProblem"("organizationId", "patientId", "status");

-- CreateIndex
CREATE INDEX "PatientProblem_organizationId_icd10Code_idx" ON "PatientProblem"("organizationId", "icd10Code");

-- CreateIndex
CREATE UNIQUE INDEX "PatientProblem_organizationId_id_key" ON "PatientProblem"("organizationId", "id");

-- CreateIndex
CREATE INDEX "PatientMedication_organizationId_patientId_status_idx" ON "PatientMedication"("organizationId", "patientId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "PatientMedication_organizationId_id_key" ON "PatientMedication"("organizationId", "id");

-- CreateIndex
CREATE INDEX "PatientVital_organizationId_patientId_recordedAt_idx" ON "PatientVital"("organizationId", "patientId", "recordedAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "PatientVital_organizationId_id_key" ON "PatientVital"("organizationId", "id");

-- AddForeignKey
ALTER TABLE "Patient" ADD CONSTRAINT "Patient_organizationId_nkdaRecordedByUserId_fkey" FOREIGN KEY ("organizationId", "nkdaRecordedByUserId") REFERENCES "User"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PatientAllergy" ADD CONSTRAINT "PatientAllergy_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PatientAllergy" ADD CONSTRAINT "PatientAllergy_organizationId_patientId_fkey" FOREIGN KEY ("organizationId", "patientId") REFERENCES "Patient"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PatientAllergy" ADD CONSTRAINT "PatientAllergy_organizationId_recordedByUserId_fkey" FOREIGN KEY ("organizationId", "recordedByUserId") REFERENCES "User"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PatientProblem" ADD CONSTRAINT "PatientProblem_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PatientProblem" ADD CONSTRAINT "PatientProblem_organizationId_patientId_fkey" FOREIGN KEY ("organizationId", "patientId") REFERENCES "Patient"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PatientProblem" ADD CONSTRAINT "PatientProblem_organizationId_recordedByUserId_fkey" FOREIGN KEY ("organizationId", "recordedByUserId") REFERENCES "User"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PatientMedication" ADD CONSTRAINT "PatientMedication_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PatientMedication" ADD CONSTRAINT "PatientMedication_organizationId_patientId_fkey" FOREIGN KEY ("organizationId", "patientId") REFERENCES "Patient"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PatientMedication" ADD CONSTRAINT "PatientMedication_organizationId_recordedByUserId_fkey" FOREIGN KEY ("organizationId", "recordedByUserId") REFERENCES "User"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PatientVital" ADD CONSTRAINT "PatientVital_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PatientVital" ADD CONSTRAINT "PatientVital_organizationId_patientId_fkey" FOREIGN KEY ("organizationId", "patientId") REFERENCES "Patient"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PatientVital" ADD CONSTRAINT "PatientVital_organizationId_recordedByUserId_fkey" FOREIGN KEY ("organizationId", "recordedByUserId") REFERENCES "User"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ─────────────────────────────────────────────
-- Hand-written rules (not expressible in schema.prisma)
-- ─────────────────────────────────────────────

-- NKDA: who and when are recorded together.
ALTER TABLE "Patient"
  ADD CONSTRAINT "Patient_nkda_pair_check"
    CHECK (("nkdaRecordedAt" IS NULL) = ("nkdaRecordedByUserId" IS NULL));

-- Allergies
ALTER TABLE "PatientAllergy"
  ADD CONSTRAINT "PatientAllergy_substanceName_check"
    CHECK (btrim("substanceName") <> ''),
  ADD CONSTRAINT "PatientAllergy_rxNormCode_check"
    CHECK ("rxNormCode" IS NULL OR "rxNormCode" ~ '^[0-9]{1,10}$');

-- One active entry per substance per patient (case-insensitive).
CREATE UNIQUE INDEX "PatientAllergy_active_substance_key"
  ON "PatientAllergy" ("organizationId", "patientId", lower(btrim("substanceName")))
  WHERE "status" = 'ACTIVE' AND "deletedAt" IS NULL;

-- Problems
ALTER TABLE "PatientProblem"
  ADD CONSTRAINT "PatientProblem_icd10Code_check"
    CHECK ("icd10Code" ~ '^[A-Z][0-9][0-9A-Z](\.[0-9A-Z]{1,4})?$'),
  ADD CONSTRAINT "PatientProblem_description_check"
    CHECK (btrim("description") <> ''),
  ADD CONSTRAINT "PatientProblem_resolvedDate_status_check"
    CHECK ("resolvedDate" IS NULL OR "status" = 'RESOLVED'),
  ADD CONSTRAINT "PatientProblem_dates_check"
    CHECK ("resolvedDate" IS NULL OR "onsetDate" IS NULL OR "resolvedDate" >= "onsetDate");

-- Medications
ALTER TABLE "PatientMedication"
  ADD CONSTRAINT "PatientMedication_medicationName_check"
    CHECK (btrim("medicationName") <> ''),
  ADD CONSTRAINT "PatientMedication_rxNormCode_check"
    CHECK ("rxNormCode" IS NULL OR "rxNormCode" ~ '^[0-9]{1,10}$'),
  ADD CONSTRAINT "PatientMedication_dates_check"
    CHECK ("endDate" IS NULL OR "startDate" IS NULL OR "endDate" >= "startDate");

-- Vitals: plausible ranges, BP entered as a pair, at least one measurement.
ALTER TABLE "PatientVital"
  ADD CONSTRAINT "PatientVital_heightInches_check"
    CHECK ("heightInches" IS NULL OR "heightInches" BETWEEN 10 AND 108),
  ADD CONSTRAINT "PatientVital_weightLbs_check"
    CHECK ("weightLbs" IS NULL OR "weightLbs" BETWEEN 0.5 AND 1500),
  ADD CONSTRAINT "PatientVital_bp_pair_check"
    CHECK (("bpSystolic" IS NULL) = ("bpDiastolic" IS NULL)),
  ADD CONSTRAINT "PatientVital_bpSystolic_check"
    CHECK ("bpSystolic" IS NULL OR "bpSystolic" BETWEEN 40 AND 300),
  ADD CONSTRAINT "PatientVital_bpDiastolic_check"
    CHECK ("bpDiastolic" IS NULL OR "bpDiastolic" BETWEEN 20 AND 200),
  ADD CONSTRAINT "PatientVital_bp_order_check"
    CHECK ("bpSystolic" IS NULL OR "bpSystolic" > "bpDiastolic"),
  ADD CONSTRAINT "PatientVital_heartRate_check"
    CHECK ("heartRate" IS NULL OR "heartRate" BETWEEN 20 AND 300),
  ADD CONSTRAINT "PatientVital_respiratoryRate_check"
    CHECK ("respiratoryRate" IS NULL OR "respiratoryRate" BETWEEN 4 AND 80),
  ADD CONSTRAINT "PatientVital_tempFahrenheit_check"
    CHECK ("tempFahrenheit" IS NULL OR "tempFahrenheit" BETWEEN 85 AND 115),
  ADD CONSTRAINT "PatientVital_spo2Percent_check"
    CHECK ("spo2Percent" IS NULL OR "spo2Percent" BETWEEN 50 AND 100),
  ADD CONSTRAINT "PatientVital_painScore_check"
    CHECK ("painScore" IS NULL OR "painScore" BETWEEN 0 AND 10),
  ADD CONSTRAINT "PatientVital_has_measurement_check"
    CHECK (num_nonnulls("heightInches", "weightLbs", "bpSystolic", "heartRate",
                        "respiratoryRate", "tempFahrenheit", "spo2Percent", "painScore") > 0);

-- BMI is always computed by the database: 703 x lb / in^2, rounded to 0.1.
-- Null unless both height and weight are present. Any value sent is replaced.
CREATE OR REPLACE FUNCTION "patient_vital_set_bmi"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  computed numeric;
BEGIN
  IF NEW."heightInches" IS NULL OR NEW."weightLbs" IS NULL THEN
    NEW."bmi" := NULL;
    RETURN NEW;
  END IF;

  computed := round(703 * NEW."weightLbs" / (NEW."heightInches" * NEW."heightInches"), 1);
  IF computed < 5 OR computed > 250 THEN
    RAISE EXCEPTION 'BMI % from height % in and weight % lb is not plausible; check the values',
      computed, NEW."heightInches", NEW."weightLbs"
      USING ERRCODE = 'check_violation';
  END IF;

  NEW."bmi" := computed;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "PatientVital_set_bmi"
  BEFORE INSERT OR UPDATE ON "PatientVital"
  FOR EACH ROW
  EXECUTE FUNCTION "patient_vital_set_bmi"();

-- NKDA and an active medication allergy can never exist together.
-- Both triggers work through the Patient row lock, so two concurrent
-- transactions cannot each pass the check.
CREATE OR REPLACE FUNCTION "patient_allergy_check_nkda"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  nkda_at timestamptz;
BEGIN
  IF NEW."allergenType" = 'MEDICATION' AND NEW."status" = 'ACTIVE' AND NEW."deletedAt" IS NULL THEN
    SELECT "nkdaRecordedAt" INTO nkda_at
      FROM "Patient"
      WHERE "organizationId" = NEW."organizationId" AND "id" = NEW."patientId"
      FOR UPDATE;
    IF nkda_at IS NOT NULL THEN
      RAISE EXCEPTION 'Patient % is marked NKDA: clear "nkdaRecordedAt" before adding an active medication allergy',
        NEW."patientId"
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "PatientAllergy_check_nkda"
  BEFORE INSERT OR UPDATE ON "PatientAllergy"
  FOR EACH ROW
  EXECUTE FUNCTION "patient_allergy_check_nkda"();

CREATE OR REPLACE FUNCTION "patient_check_nkda"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW."nkdaRecordedAt" IS NOT NULL AND EXISTS (
    SELECT 1 FROM "PatientAllergy"
    WHERE "organizationId" = NEW."organizationId"
      AND "patientId" = NEW."id"
      AND "allergenType" = 'MEDICATION'
      AND "status" = 'ACTIVE'
      AND "deletedAt" IS NULL
  ) THEN
    RAISE EXCEPTION 'Patient % has an active medication allergy and cannot be marked NKDA', NEW."id"
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "Patient_check_nkda"
  BEFORE INSERT OR UPDATE OF "nkdaRecordedAt" ON "Patient"
  FOR EACH ROW
  EXECUTE FUNCTION "patient_check_nkda"();

-- Soft-delete only: block hard DELETE and TRUNCATE (function from the
-- patient_registry migration).
CREATE TRIGGER "PatientAllergy_block_delete"
  BEFORE DELETE ON "PatientAllergy" FOR EACH ROW EXECUTE FUNCTION "block_hard_delete"();
CREATE TRIGGER "PatientAllergy_block_truncate"
  BEFORE TRUNCATE ON "PatientAllergy" FOR EACH STATEMENT EXECUTE FUNCTION "block_hard_delete"();

CREATE TRIGGER "PatientProblem_block_delete"
  BEFORE DELETE ON "PatientProblem" FOR EACH ROW EXECUTE FUNCTION "block_hard_delete"();
CREATE TRIGGER "PatientProblem_block_truncate"
  BEFORE TRUNCATE ON "PatientProblem" FOR EACH STATEMENT EXECUTE FUNCTION "block_hard_delete"();

CREATE TRIGGER "PatientMedication_block_delete"
  BEFORE DELETE ON "PatientMedication" FOR EACH ROW EXECUTE FUNCTION "block_hard_delete"();
CREATE TRIGGER "PatientMedication_block_truncate"
  BEFORE TRUNCATE ON "PatientMedication" FOR EACH STATEMENT EXECUTE FUNCTION "block_hard_delete"();

CREATE TRIGGER "PatientVital_block_delete"
  BEFORE DELETE ON "PatientVital" FOR EACH ROW EXECUTE FUNCTION "block_hard_delete"();
CREATE TRIGGER "PatientVital_block_truncate"
  BEFORE TRUNCATE ON "PatientVital" FOR EACH STATEMENT EXECUTE FUNCTION "block_hard_delete"();
