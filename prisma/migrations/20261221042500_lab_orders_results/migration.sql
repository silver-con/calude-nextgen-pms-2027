-- CreateEnum
CREATE TYPE "LabOrderPriority" AS ENUM ('ROUTINE', 'STAT', 'FASTING');

-- CreateEnum
CREATE TYPE "LabOrderStatus" AS ENUM ('DRAFT', 'ORDERED', 'SPECIMEN_COLLECTED', 'IN_PROGRESS', 'PARTIAL_RESULTS', 'FINAL_RESULTS', 'REVIEWED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "LabAbnormalFlag" AS ENUM ('NORMAL', 'LOW', 'HIGH', 'CRITICAL_LOW', 'CRITICAL_HIGH', 'ABNORMAL');

-- CreateTable
CREATE TABLE "LabOrder" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "orderNumber" VARCHAR(20) NOT NULL,
    "patientId" UUID NOT NULL,
    "encounterId" UUID,
    "orderingProviderId" UUID NOT NULL,
    "locationId" UUID NOT NULL,
    "performingLabName" VARCHAR(200) NOT NULL,
    "priority" "LabOrderPriority" NOT NULL DEFAULT 'ROUTINE',
    "clinicalNotes" VARCHAR(1000),
    "status" "LabOrderStatus" NOT NULL DEFAULT 'DRAFT',
    "orderedAt" TIMESTAMPTZ(6),
    "collectedAt" TIMESTAMPTZ(6),
    "cancellationReason" VARCHAR(500),
    "reviewedAt" TIMESTAMPTZ(6),
    "reviewedByUserId" UUID,
    "reviewNotes" VARCHAR(1000),
    "createdByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "LabOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LabOrderTest" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "labOrderId" UUID NOT NULL,
    "testCode" VARCHAR(20) NOT NULL,
    "cptCode" VARCHAR(5),
    "testName" VARCHAR(200) NOT NULL,
    "icd10Codes" VARCHAR(100) NOT NULL,
    "specimenType" VARCHAR(100),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "LabOrderTest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LabResultItem" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "labOrderId" UUID NOT NULL,
    "labOrderTestId" UUID,
    "analyteName" VARCHAR(200) NOT NULL,
    "loincCode" VARCHAR(10),
    "resultValue" VARCHAR(100) NOT NULL,
    "unit" VARCHAR(50),
    "referenceRange" VARCHAR(100),
    "abnormalFlag" "LabAbnormalFlag" NOT NULL,
    "resultedAt" TIMESTAMPTZ(6) NOT NULL,
    "notes" VARCHAR(500),
    "replacesResultId" UUID,
    "recordedByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "LabResultItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LabOrder_organizationId_patientId_createdAt_idx" ON "LabOrder"("organizationId", "patientId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "LabOrder_organizationId_encounterId_idx" ON "LabOrder"("organizationId", "encounterId");

-- CreateIndex
CREATE INDEX "LabOrder_organizationId_status_createdAt_idx" ON "LabOrder"("organizationId", "status", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "LabOrder_organizationId_orderingProviderId_status_createdAt_idx" ON "LabOrder"("organizationId", "orderingProviderId", "status", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "LabOrder_organizationId_locationId_createdAt_idx" ON "LabOrder"("organizationId", "locationId", "createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "LabOrder_organizationId_id_key" ON "LabOrder"("organizationId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "LabOrder_organizationId_orderNumber_key" ON "LabOrder"("organizationId", "orderNumber");

-- CreateIndex
CREATE UNIQUE INDEX "LabOrderTest_organizationId_id_key" ON "LabOrderTest"("organizationId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "LabOrderTest_organizationId_labOrderId_id_key" ON "LabOrderTest"("organizationId", "labOrderId", "id");

-- CreateIndex
CREATE INDEX "LabResultItem_organizationId_labOrderId_labOrderTestId_idx" ON "LabResultItem"("organizationId", "labOrderId", "labOrderTestId");

-- CreateIndex
CREATE UNIQUE INDEX "LabResultItem_organizationId_id_key" ON "LabResultItem"("organizationId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "LabResultItem_organizationId_labOrderId_id_key" ON "LabResultItem"("organizationId", "labOrderId", "id");

-- AddForeignKey
ALTER TABLE "LabOrder" ADD CONSTRAINT "LabOrder_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabOrder" ADD CONSTRAINT "LabOrder_organizationId_patientId_fkey" FOREIGN KEY ("organizationId", "patientId") REFERENCES "Patient"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabOrder" ADD CONSTRAINT "LabOrder_organizationId_patientId_encounterId_fkey" FOREIGN KEY ("organizationId", "patientId", "encounterId") REFERENCES "Encounter"("organizationId", "patientId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabOrder" ADD CONSTRAINT "LabOrder_organizationId_orderingProviderId_fkey" FOREIGN KEY ("organizationId", "orderingProviderId") REFERENCES "User"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabOrder" ADD CONSTRAINT "LabOrder_organizationId_locationId_fkey" FOREIGN KEY ("organizationId", "locationId") REFERENCES "ClinicLocation"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabOrder" ADD CONSTRAINT "LabOrder_organizationId_reviewedByUserId_fkey" FOREIGN KEY ("organizationId", "reviewedByUserId") REFERENCES "User"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabOrder" ADD CONSTRAINT "LabOrder_organizationId_createdByUserId_fkey" FOREIGN KEY ("organizationId", "createdByUserId") REFERENCES "User"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabOrderTest" ADD CONSTRAINT "LabOrderTest_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabOrderTest" ADD CONSTRAINT "LabOrderTest_organizationId_labOrderId_fkey" FOREIGN KEY ("organizationId", "labOrderId") REFERENCES "LabOrder"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabResultItem" ADD CONSTRAINT "LabResultItem_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabResultItem" ADD CONSTRAINT "LabResultItem_organizationId_labOrderId_fkey" FOREIGN KEY ("organizationId", "labOrderId") REFERENCES "LabOrder"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabResultItem" ADD CONSTRAINT "LabResultItem_organizationId_labOrderId_labOrderTestId_fkey" FOREIGN KEY ("organizationId", "labOrderId", "labOrderTestId") REFERENCES "LabOrderTest"("organizationId", "labOrderId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabResultItem" ADD CONSTRAINT "LabResultItem_organizationId_labOrderId_replacesResultId_fkey" FOREIGN KEY ("organizationId", "labOrderId", "replacesResultId") REFERENCES "LabResultItem"("organizationId", "labOrderId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LabResultItem" ADD CONSTRAINT "LabResultItem_organizationId_recordedByUserId_fkey" FOREIGN KEY ("organizationId", "recordedByUserId") REFERENCES "User"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ─────────────────────────────────────────────
-- Hand-written rules (not expressible in schema.prisma)
-- ─────────────────────────────────────────────

-- Requisition header
ALTER TABLE "LabOrder"
  ADD CONSTRAINT "LabOrder_orderNumber_check"
    CHECK ("orderNumber" ~ '^LAB-[0-9]{6,}$'),
  ADD CONSTRAINT "LabOrder_performingLabName_check"
    CHECK ("performingLabName" ~ '\S'),
  ADD CONSTRAINT "LabOrder_orderedAt_check"
    CHECK (CASE "status"
      WHEN 'DRAFT' THEN "orderedAt" IS NULL
      WHEN 'CANCELLED' THEN true
      ELSE "orderedAt" IS NOT NULL
    END),
  ADD CONSTRAINT "LabOrder_collectedAt_check"
    CHECK ("status" <> 'SPECIMEN_COLLECTED' OR "collectedAt" IS NOT NULL),
  ADD CONSTRAINT "LabOrder_cancellationReason_check"
    CHECK ("cancellationReason" IS NULL OR "status" = 'CANCELLED'),
  ADD CONSTRAINT "LabOrder_review_check"
    CHECK (CASE "status"
      WHEN 'REVIEWED' THEN "reviewedAt" IS NOT NULL AND "reviewedByUserId" IS NOT NULL
      ELSE "reviewedAt" IS NULL AND "reviewedByUserId" IS NULL AND "reviewNotes" IS NULL
    END),
  ADD CONSTRAINT "LabOrder_deleted_draft_check"
    CHECK ("deletedAt" IS NULL OR "status" = 'DRAFT');

-- Ordered tests
ALTER TABLE "LabOrderTest"
  ADD CONSTRAINT "LabOrderTest_testCode_check"
    CHECK ("testCode" ~ '\S'),
  ADD CONSTRAINT "LabOrderTest_testName_check"
    CHECK ("testName" ~ '\S'),
  ADD CONSTRAINT "LabOrderTest_cptCode_check"
    CHECK ("cptCode" IS NULL OR "cptCode" ~ '^([0-9]{4}[0-9A-Z]|[A-Z][0-9]{4})$'),
  -- One or more codes separated by ", ", e.g. "E78.5, E11.9".
  ADD CONSTRAINT "LabOrderTest_icd10Codes_check"
    CHECK ("icd10Codes" ~ '^[A-Z][0-9][0-9A-Z](\.[0-9A-Z]{1,4})?(, [A-Z][0-9][0-9A-Z](\.[0-9A-Z]{1,4})?)*$');

CREATE UNIQUE INDEX "LabOrderTest_active_testCode_key"
  ON "LabOrderTest" ("organizationId", "labOrderId", "testCode")
  WHERE "deletedAt" IS NULL;

-- Results
ALTER TABLE "LabResultItem"
  ADD CONSTRAINT "LabResultItem_analyteName_check"
    CHECK ("analyteName" ~ '\S'),
  ADD CONSTRAINT "LabResultItem_resultValue_check"
    CHECK ("resultValue" ~ '\S'),
  ADD CONSTRAINT "LabResultItem_loincCode_check"
    CHECK ("loincCode" IS NULL OR "loincCode" ~ '^[0-9]{1,7}-[0-9]$'),
  ADD CONSTRAINT "LabResultItem_replaces_check"
    CHECK ("replacesResultId" <> "id");

-- A result has at most one live correction.
CREATE UNIQUE INDEX "LabResultItem_active_replacesResultId_key"
  ON "LabResultItem" ("organizationId", "labOrderId", "replacesResultId")
  WHERE "deletedAt" IS NULL AND "replacesResultId" IS NOT NULL;

-- Status rules. PostgreSQL locks the order row before this trigger runs, and
-- the test and result triggers below lock the same row, so a test or result
-- cannot change while the order's status is changing.
CREATE OR REPLACE FUNCTION "lab_order_enforce_integrity"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  has_results boolean;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW."status" <> 'DRAFT' THEN
      RAISE EXCEPTION 'Lab order must be created as DRAFT'
        USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;

  IF (NEW."id", NEW."organizationId", NEW."patientId", NEW."orderNumber", NEW."createdByUserId", NEW."createdAt")
     IS DISTINCT FROM
     (OLD."id", OLD."organizationId", OLD."patientId", OLD."orderNumber", OLD."createdByUserId", OLD."createdAt") THEN
    RAISE EXCEPTION 'Lab order %: patient, order number and creator cannot be changed', OLD."orderNumber"
      USING ERRCODE = 'check_violation';
  END IF;

  IF OLD."status" = 'CANCELLED'
     AND to_jsonb(NEW) - 'updatedAt' IS DISTINCT FROM to_jsonb(OLD) - 'updatedAt' THEN
    RAISE EXCEPTION 'Lab order % is cancelled and cannot be changed', OLD."orderNumber"
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF OLD."status" <> 'DRAFT' AND NEW."status" = 'DRAFT' THEN
    RAISE EXCEPTION 'Lab order % was already placed and cannot go back to DRAFT', OLD."orderNumber"
      USING ERRCODE = 'check_violation';
  END IF;

  IF OLD."status" = 'DRAFT' AND NEW."status" <> 'DRAFT' AND NOT EXISTS (
    SELECT 1 FROM "LabOrderTest"
    WHERE "organizationId" = NEW."organizationId" AND "labOrderId" = NEW."id" AND "deletedAt" IS NULL
  ) THEN
    RAISE EXCEPTION 'Lab order % needs at least one test', OLD."orderNumber"
      USING ERRCODE = 'check_violation';
  END IF;

  IF NEW."status" = 'REVIEWED' AND OLD."status" NOT IN ('FINAL_RESULTS', 'REVIEWED') THEN
    RAISE EXCEPTION 'Lab order % can be reviewed only after its final results', OLD."orderNumber"
      USING ERRCODE = 'check_violation';
  END IF;

  IF OLD."status" = 'REVIEWED' THEN
    IF NEW."status" NOT IN ('REVIEWED', 'FINAL_RESULTS') THEN
      RAISE EXCEPTION 'Lab order % is reviewed and can only go back to FINAL_RESULTS', OLD."orderNumber"
        USING ERRCODE = 'check_violation';
    END IF;
    IF NEW."status" = 'REVIEWED'
       AND (NEW."reviewedAt", NEW."reviewedByUserId", NEW."reviewNotes")
           IS DISTINCT FROM (OLD."reviewedAt", OLD."reviewedByUserId", OLD."reviewNotes") THEN
      RAISE EXCEPTION 'Lab order % is reviewed: its sign-off cannot be changed', OLD."orderNumber"
        USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;

  IF NEW."status" IN ('PARTIAL_RESULTS', 'FINAL_RESULTS', 'REVIEWED', 'CANCELLED') THEN
    has_results := EXISTS (
      SELECT 1 FROM "LabResultItem"
      WHERE "organizationId" = NEW."organizationId" AND "labOrderId" = NEW."id" AND "deletedAt" IS NULL
    );
    IF NEW."status" = 'CANCELLED' AND has_results THEN
      RAISE EXCEPTION 'Lab order % has results and cannot be cancelled', OLD."orderNumber"
        USING ERRCODE = 'check_violation';
    ELSIF NEW."status" <> 'CANCELLED' AND NOT has_results THEN
      RAISE EXCEPTION 'Lab order % has no results and cannot be %', OLD."orderNumber", NEW."status"
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER "LabOrder_enforce_integrity"
  BEFORE INSERT OR UPDATE ON "LabOrder"
  FOR EACH ROW
  EXECUTE FUNCTION "lab_order_enforce_integrity"();

-- Tests are added, removed and swapped only on a live draft. ICD-10 codes and
-- specimen type stay editable until the order is reviewed or cancelled.
CREATE OR REPLACE FUNCTION "lab_order_test_enforce_integrity"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  parent record;
  editable text[] := ARRAY['icd10Codes', 'specimenType', 'updatedAt'];
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW."id", NEW."organizationId", NEW."labOrderId")
     IS DISTINCT FROM (OLD."id", OLD."organizationId", OLD."labOrderId") THEN
    RAISE EXCEPTION 'LabOrderTest % cannot be moved to another order', OLD."id"
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT "orderNumber", "status", "deletedAt" INTO parent
    FROM "LabOrder"
    WHERE "organizationId" = NEW."organizationId" AND "id" = NEW."labOrderId"
    FOR NO KEY UPDATE;

  -- A missing order is left to the foreign key.
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  IF parent."deletedAt" IS NOT NULL OR parent."status" IN ('REVIEWED', 'CANCELLED') THEN
    RAISE EXCEPTION 'Lab order % is reviewed, cancelled or deleted: its tests cannot be changed', parent."orderNumber"
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF parent."status" <> 'DRAFT'
     AND (TG_OP = 'INSERT' OR to_jsonb(NEW) - editable IS DISTINCT FROM to_jsonb(OLD) - editable) THEN
    RAISE EXCEPTION 'Lab order % is not a draft: only ICD-10 codes and specimen type can be changed', parent."orderNumber"
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "LabOrderTest_enforce_integrity"
  BEFORE INSERT OR UPDATE ON "LabOrderTest"
  FOR EACH ROW
  EXECUTE FUNCTION "lab_order_test_enforce_integrity"();

-- Results are added only to a placed order, are never overwritten, and are
-- locked by the review. Only deletedAt (entered in error) can change.
CREATE OR REPLACE FUNCTION "lab_result_item_enforce_integrity"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  parent record;
  editable text[] := ARRAY['deletedAt', 'updatedAt'];
BEGIN
  IF TG_OP = 'UPDATE' AND to_jsonb(NEW) - editable IS DISTINCT FROM to_jsonb(OLD) - editable THEN
    RAISE EXCEPTION 'LabResultItem % cannot be overwritten: add a correction instead', OLD."id"
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT "orderNumber", "status", "deletedAt" INTO parent
    FROM "LabOrder"
    WHERE "organizationId" = NEW."organizationId" AND "id" = NEW."labOrderId"
    FOR NO KEY UPDATE;

  -- A missing order is left to the foreign key.
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  IF parent."deletedAt" IS NOT NULL OR parent."status" IN ('DRAFT', 'REVIEWED', 'CANCELLED') THEN
    RAISE EXCEPTION 'Lab order % is a draft, reviewed, cancelled or deleted: its results cannot be changed', parent."orderNumber"
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF TG_OP = 'INSERT' THEN
    -- Links to rows that do not exist are left to the foreign keys.
    IF EXISTS (
      SELECT 1 FROM "LabOrderTest"
      WHERE "organizationId" = NEW."organizationId" AND "id" = NEW."labOrderTestId" AND "deletedAt" IS NOT NULL
    ) THEN
      RAISE EXCEPTION 'A result cannot be linked to a removed test'
        USING ERRCODE = 'check_violation';
    END IF;
    IF EXISTS (
      SELECT 1 FROM "LabResultItem"
      WHERE "organizationId" = NEW."organizationId" AND "id" = NEW."replacesResultId" AND "deletedAt" IS NOT NULL
    ) THEN
      RAISE EXCEPTION 'A deleted result cannot be corrected: add a new result instead'
        USING ERRCODE = 'check_violation';
    END IF;
  ELSIF NEW."deletedAt" IS NOT NULL AND OLD."deletedAt" IS NULL
        AND parent."status" IN ('PARTIAL_RESULTS', 'FINAL_RESULTS')
        AND NOT EXISTS (
          SELECT 1 FROM "LabResultItem"
          WHERE "organizationId" = NEW."organizationId" AND "labOrderId" = NEW."labOrderId"
            AND "id" <> NEW."id" AND "deletedAt" IS NULL
        ) THEN
    RAISE EXCEPTION 'Lab order % is % and must keep at least one result: move it back to IN_PROGRESS first', parent."orderNumber", parent."status"
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "LabResultItem_enforce_integrity"
  BEFORE INSERT OR UPDATE ON "LabResultItem"
  FOR EACH ROW
  EXECUTE FUNCTION "lab_result_item_enforce_integrity"();

-- Soft-delete only: block hard DELETE and TRUNCATE (function from the
-- patient_registry migration).
CREATE TRIGGER "LabOrder_block_delete"
  BEFORE DELETE ON "LabOrder" FOR EACH ROW EXECUTE FUNCTION "block_hard_delete"();
CREATE TRIGGER "LabOrder_block_truncate"
  BEFORE TRUNCATE ON "LabOrder" FOR EACH STATEMENT EXECUTE FUNCTION "block_hard_delete"();

CREATE TRIGGER "LabOrderTest_block_delete"
  BEFORE DELETE ON "LabOrderTest" FOR EACH ROW EXECUTE FUNCTION "block_hard_delete"();
CREATE TRIGGER "LabOrderTest_block_truncate"
  BEFORE TRUNCATE ON "LabOrderTest" FOR EACH STATEMENT EXECUTE FUNCTION "block_hard_delete"();

CREATE TRIGGER "LabResultItem_block_delete"
  BEFORE DELETE ON "LabResultItem" FOR EACH ROW EXECUTE FUNCTION "block_hard_delete"();
CREATE TRIGGER "LabResultItem_block_truncate"
  BEFORE TRUNCATE ON "LabResultItem" FOR EACH STATEMENT EXECUTE FUNCTION "block_hard_delete"();
