-- CreateEnum
CREATE TYPE "AdministrativeSex" AS ENUM ('MALE', 'FEMALE', 'OTHER', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "ContactMethod" AS ENUM ('SMS', 'PHONE', 'EMAIL');

-- CreateEnum
CREATE TYPE "InsurancePriority" AS ENUM ('PRIMARY', 'SECONDARY', 'TERTIARY');

-- CreateEnum
CREATE TYPE "CoverageType" AS ENUM ('COMMERCIAL', 'MEDICARE', 'MEDICAID', 'WORKERS_COMP', 'AUTO_NO_FAULT', 'SELF_PAY');

-- CreateEnum
CREATE TYPE "PolicyHolderRelationship" AS ENUM ('SELF', 'SPOUSE', 'CHILD', 'OTHER');

-- CreateTable
CREATE TABLE "OrganizationSequence" (
    "organizationId" UUID NOT NULL,
    "key" VARCHAR(50) NOT NULL,
    "lastValue" INTEGER NOT NULL DEFAULT 100,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "OrganizationSequence_pkey" PRIMARY KEY ("organizationId","key")
);

-- CreateTable
CREATE TABLE "Patient" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "mrn" VARCHAR(20) NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "firstName" VARCHAR(100) NOT NULL,
    "middleName" VARCHAR(100),
    "lastName" VARCHAR(100) NOT NULL,
    "preferredName" VARCHAR(100),
    "dateOfBirth" DATE NOT NULL,
    "administrativeSex" "AdministrativeSex" NOT NULL DEFAULT 'UNKNOWN',
    "genderIdentity" VARCHAR(100),
    "preferredLanguage" VARCHAR(35),
    "ssnLast4Encrypted" VARCHAR(200),
    "email" VARCHAR(254),
    "phoneMobile" VARCHAR(20),
    "phoneHome" VARCHAR(20),
    "preferredContactMethod" "ContactMethod",
    "addressLine1" VARCHAR(200),
    "addressLine2" VARCHAR(200),
    "city" VARCHAR(100),
    "state" CHAR(2),
    "postalCode" VARCHAR(10),
    "primaryProviderId" UUID,
    "preferredPharmacyName" VARCHAR(200),
    "preferredPharmacyNcpdpId" VARCHAR(7),
    "preferredPharmacyPhone" VARCHAR(20),
    "preferredPharmacyAddress" VARCHAR(300),
    "emergencyContactName" VARCHAR(200),
    "emergencyContactRelationship" VARCHAR(50),
    "emergencyContactPhone" VARCHAR(20),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "Patient_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PatientInsurance" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "priority" "InsurancePriority" NOT NULL,
    "coverageType" "CoverageType" NOT NULL,
    "payerName" VARCHAR(200) NOT NULL,
    "payerId" VARCHAR(20),
    "planName" VARCHAR(200),
    "memberId" VARCHAR(50),
    "groupNumber" VARCHAR(50),
    "policyHolderName" VARCHAR(200),
    "policyHolderDob" DATE,
    "relationshipToPatient" "PolicyHolderRelationship" NOT NULL DEFAULT 'SELF',
    "effectiveDate" DATE,
    "terminationDate" DATE,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "PatientInsurance_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Patient_organizationId_lastName_firstName_idx" ON "Patient"("organizationId", "lastName", "firstName");

-- CreateIndex
CREATE INDEX "Patient_organizationId_dateOfBirth_idx" ON "Patient"("organizationId", "dateOfBirth");

-- CreateIndex
CREATE INDEX "Patient_organizationId_primaryProviderId_idx" ON "Patient"("organizationId", "primaryProviderId");

-- CreateIndex
CREATE UNIQUE INDEX "Patient_organizationId_id_key" ON "Patient"("organizationId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Patient_organizationId_mrn_key" ON "Patient"("organizationId", "mrn");

-- CreateIndex
CREATE INDEX "PatientInsurance_organizationId_patientId_idx" ON "PatientInsurance"("organizationId", "patientId");

-- CreateIndex
CREATE INDEX "PatientInsurance_organizationId_payerId_idx" ON "PatientInsurance"("organizationId", "payerId");

-- CreateIndex
CREATE UNIQUE INDEX "PatientInsurance_organizationId_id_key" ON "PatientInsurance"("organizationId", "id");

-- AddForeignKey
ALTER TABLE "OrganizationSequence" ADD CONSTRAINT "OrganizationSequence_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Patient" ADD CONSTRAINT "Patient_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Patient" ADD CONSTRAINT "Patient_organizationId_primaryProviderId_fkey" FOREIGN KEY ("organizationId", "primaryProviderId") REFERENCES "User"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PatientInsurance" ADD CONSTRAINT "PatientInsurance_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PatientInsurance" ADD CONSTRAINT "PatientInsurance_organizationId_patientId_fkey" FOREIGN KEY ("organizationId", "patientId") REFERENCES "Patient"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ─────────────────────────────────────────────────────────────
-- Rules Prisma cannot express in schema.prisma
-- ─────────────────────────────────────────────────────────────

-- One active policy per priority (PRIMARY/SECONDARY/TERTIARY) per patient.
-- Inactive or soft-deleted policies are kept as history and do not count.
CREATE UNIQUE INDEX "PatientInsurance_active_priority_key"
  ON "PatientInsurance" ("organizationId", "patientId", "priority")
  WHERE "isActive" AND "deletedAt" IS NULL;

-- Patient format checks.
ALTER TABLE "Patient"
  ADD CONSTRAINT "Patient_mrn_format_check"
    CHECK ("mrn" ~ '^MRN-[0-9]{6,}$'),
  ADD CONSTRAINT "Patient_state_format_check"
    CHECK ("state" IS NULL OR "state" ~ '^[A-Z]{2}$'),
  ADD CONSTRAINT "Patient_postalCode_format_check"
    CHECK ("postalCode" IS NULL OR "postalCode" ~ '^[0-9]{5}(-[0-9]{4})?$'),
  ADD CONSTRAINT "Patient_preferredPharmacyNcpdpId_format_check"
    CHECK ("preferredPharmacyNcpdpId" IS NULL OR "preferredPharmacyNcpdpId" ~ '^[0-9]{7}$');

-- Insurance checks.
ALTER TABLE "PatientInsurance"
  ADD CONSTRAINT "PatientInsurance_memberId_required_check"
    CHECK ("coverageType" = 'SELF_PAY' OR ("memberId" IS NOT NULL AND btrim("memberId") <> '')),
  ADD CONSTRAINT "PatientInsurance_dates_check"
    CHECK ("terminationDate" IS NULL OR "effectiveDate" IS NULL OR "terminationDate" >= "effectiveDate");

-- Patient and PatientInsurance are soft-delete only (set "deletedAt").
-- Hard DELETE and TRUNCATE are blocked for every role; UPDATE is allowed.
CREATE OR REPLACE FUNCTION "block_hard_delete"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION '% is soft-delete only: set "deletedAt" instead of %', TG_TABLE_NAME, TG_OP
    USING ERRCODE = 'insufficient_privilege';
END;
$$;

CREATE TRIGGER "Patient_block_delete"
  BEFORE DELETE ON "Patient"
  FOR EACH ROW
  EXECUTE FUNCTION "block_hard_delete"();

CREATE TRIGGER "Patient_block_truncate"
  BEFORE TRUNCATE ON "Patient"
  FOR EACH STATEMENT
  EXECUTE FUNCTION "block_hard_delete"();

CREATE TRIGGER "PatientInsurance_block_delete"
  BEFORE DELETE ON "PatientInsurance"
  FOR EACH ROW
  EXECUTE FUNCTION "block_hard_delete"();

CREATE TRIGGER "PatientInsurance_block_truncate"
  BEFORE TRUNCATE ON "PatientInsurance"
  FOR EACH STATEMENT
  EXECUTE FUNCTION "block_hard_delete"();
