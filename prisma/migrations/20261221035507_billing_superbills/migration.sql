-- CreateEnum
CREATE TYPE "SuperbillStatus" AS ENUM ('DRAFT', 'READY_TO_SUBMIT', 'SUBMITTED', 'ACCEPTED', 'DENIED', 'PARTIALLY_PAID', 'PAID', 'PATIENT_BALANCE', 'VOID');

-- CreateEnum
CREATE TYPE "BillingTransactionSource" AS ENUM ('INSURANCE_PRIMARY', 'INSURANCE_SECONDARY', 'PATIENT', 'ADJUSTMENT');

-- CreateEnum
CREATE TYPE "BillingTransactionType" AS ENUM ('PAYMENT', 'CONTRACTUAL_ADJUSTMENT', 'WRITEOFF', 'REFUND');

-- CreateTable
CREATE TABLE "FeeScheduleItem" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "cptCode" VARCHAR(5) NOT NULL,
    "modifier" VARCHAR(2),
    "description" VARCHAR(300) NOT NULL,
    "standardFeeCents" INTEGER NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "FeeScheduleItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Superbill" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "claimNumber" VARCHAR(20) NOT NULL,
    "encounterId" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "providerId" UUID NOT NULL,
    "locationId" UUID NOT NULL,
    "primaryInsuranceId" UUID,
    "secondaryInsuranceId" UUID,
    "payerNameSnapshot" VARCHAR(200) NOT NULL,
    "memberIdSnapshot" VARCHAR(50),
    "placeOfServiceCode" VARCHAR(2) NOT NULL,
    "status" "SuperbillStatus" NOT NULL DEFAULT 'DRAFT',
    "totalChargeCents" INTEGER NOT NULL DEFAULT 0,
    "insurancePaidCents" INTEGER NOT NULL DEFAULT 0,
    "adjustmentCents" INTEGER NOT NULL DEFAULT 0,
    "patientPaidCents" INTEGER NOT NULL DEFAULT 0,
    "balanceDueCents" INTEGER NOT NULL DEFAULT 0,
    "submittedAt" TIMESTAMPTZ(6),
    "denialReason" VARCHAR(500),
    "notes" VARCHAR(2000),
    "createdByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "Superbill_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SuperbillDiagnosis" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "superbillId" UUID NOT NULL,
    "icd10Code" VARCHAR(8) NOT NULL,
    "description" VARCHAR(300) NOT NULL,
    "sequence" SMALLINT NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "SuperbillDiagnosis_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SuperbillLineItem" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "superbillId" UUID NOT NULL,
    "sequence" SMALLINT NOT NULL,
    "cptCode" VARCHAR(5) NOT NULL,
    "modifier" VARCHAR(11),
    "description" VARCHAR(300) NOT NULL,
    "diagnosisPointers" VARCHAR(20),
    "units" SMALLINT NOT NULL DEFAULT 1,
    "unitChargeCents" INTEGER NOT NULL,
    "lineTotalCents" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "SuperbillLineItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BillingTransaction" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "superbillId" UUID NOT NULL,
    "transactionDate" DATE NOT NULL,
    "source" "BillingTransactionSource" NOT NULL,
    "type" "BillingTransactionType" NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "referenceNumber" VARCHAR(100),
    "notes" VARCHAR(1000),
    "reversesTransactionId" UUID,
    "recordedByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BillingTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FeeScheduleItem_organizationId_cptCode_idx" ON "FeeScheduleItem"("organizationId", "cptCode");

-- CreateIndex
CREATE UNIQUE INDEX "FeeScheduleItem_organizationId_id_key" ON "FeeScheduleItem"("organizationId", "id");

-- CreateIndex
CREATE INDEX "Superbill_organizationId_encounterId_idx" ON "Superbill"("organizationId", "encounterId");

-- CreateIndex
CREATE INDEX "Superbill_organizationId_status_createdAt_idx" ON "Superbill"("organizationId", "status", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "Superbill_organizationId_patientId_createdAt_idx" ON "Superbill"("organizationId", "patientId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "Superbill_organizationId_providerId_createdAt_idx" ON "Superbill"("organizationId", "providerId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "Superbill_organizationId_locationId_createdAt_idx" ON "Superbill"("organizationId", "locationId", "createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "Superbill_organizationId_id_key" ON "Superbill"("organizationId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Superbill_organizationId_claimNumber_key" ON "Superbill"("organizationId", "claimNumber");

-- CreateIndex
CREATE INDEX "SuperbillDiagnosis_organizationId_superbillId_idx" ON "SuperbillDiagnosis"("organizationId", "superbillId");

-- CreateIndex
CREATE INDEX "SuperbillDiagnosis_organizationId_icd10Code_idx" ON "SuperbillDiagnosis"("organizationId", "icd10Code");

-- CreateIndex
CREATE UNIQUE INDEX "SuperbillDiagnosis_organizationId_id_key" ON "SuperbillDiagnosis"("organizationId", "id");

-- CreateIndex
CREATE INDEX "SuperbillLineItem_organizationId_superbillId_idx" ON "SuperbillLineItem"("organizationId", "superbillId");

-- CreateIndex
CREATE INDEX "SuperbillLineItem_organizationId_cptCode_idx" ON "SuperbillLineItem"("organizationId", "cptCode");

-- CreateIndex
CREATE UNIQUE INDEX "SuperbillLineItem_organizationId_id_key" ON "SuperbillLineItem"("organizationId", "id");

-- CreateIndex
CREATE INDEX "BillingTransaction_organizationId_superbillId_createdAt_idx" ON "BillingTransaction"("organizationId", "superbillId", "createdAt");

-- CreateIndex
CREATE INDEX "BillingTransaction_organizationId_transactionDate_idx" ON "BillingTransaction"("organizationId", "transactionDate");

-- CreateIndex
CREATE UNIQUE INDEX "BillingTransaction_organizationId_id_key" ON "BillingTransaction"("organizationId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "BillingTransaction_organizationId_superbillId_id_key" ON "BillingTransaction"("organizationId", "superbillId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "BillingTransaction_organizationId_superbillId_reversesTrans_key" ON "BillingTransaction"("organizationId", "superbillId", "reversesTransactionId");

-- CreateIndex
CREATE UNIQUE INDEX "PatientInsurance_organizationId_patientId_id_key" ON "PatientInsurance"("organizationId", "patientId", "id");

-- AddForeignKey
ALTER TABLE "FeeScheduleItem" ADD CONSTRAINT "FeeScheduleItem_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Superbill" ADD CONSTRAINT "Superbill_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Superbill" ADD CONSTRAINT "Superbill_organizationId_patientId_fkey" FOREIGN KEY ("organizationId", "patientId") REFERENCES "Patient"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Superbill" ADD CONSTRAINT "Superbill_organizationId_patientId_encounterId_fkey" FOREIGN KEY ("organizationId", "patientId", "encounterId") REFERENCES "Encounter"("organizationId", "patientId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Superbill" ADD CONSTRAINT "Superbill_organizationId_patientId_primaryInsuranceId_fkey" FOREIGN KEY ("organizationId", "patientId", "primaryInsuranceId") REFERENCES "PatientInsurance"("organizationId", "patientId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Superbill" ADD CONSTRAINT "Superbill_organizationId_patientId_secondaryInsuranceId_fkey" FOREIGN KEY ("organizationId", "patientId", "secondaryInsuranceId") REFERENCES "PatientInsurance"("organizationId", "patientId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Superbill" ADD CONSTRAINT "Superbill_organizationId_providerId_fkey" FOREIGN KEY ("organizationId", "providerId") REFERENCES "User"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Superbill" ADD CONSTRAINT "Superbill_organizationId_locationId_fkey" FOREIGN KEY ("organizationId", "locationId") REFERENCES "ClinicLocation"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Superbill" ADD CONSTRAINT "Superbill_organizationId_createdByUserId_fkey" FOREIGN KEY ("organizationId", "createdByUserId") REFERENCES "User"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SuperbillDiagnosis" ADD CONSTRAINT "SuperbillDiagnosis_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SuperbillDiagnosis" ADD CONSTRAINT "SuperbillDiagnosis_organizationId_superbillId_fkey" FOREIGN KEY ("organizationId", "superbillId") REFERENCES "Superbill"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SuperbillLineItem" ADD CONSTRAINT "SuperbillLineItem_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SuperbillLineItem" ADD CONSTRAINT "SuperbillLineItem_organizationId_superbillId_fkey" FOREIGN KEY ("organizationId", "superbillId") REFERENCES "Superbill"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BillingTransaction" ADD CONSTRAINT "BillingTransaction_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BillingTransaction" ADD CONSTRAINT "BillingTransaction_organizationId_superbillId_fkey" FOREIGN KEY ("organizationId", "superbillId") REFERENCES "Superbill"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BillingTransaction" ADD CONSTRAINT "BillingTransaction_organizationId_recordedByUserId_fkey" FOREIGN KEY ("organizationId", "recordedByUserId") REFERENCES "User"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BillingTransaction" ADD CONSTRAINT "BillingTransaction_organizationId_superbillId_reversesTran_fkey" FOREIGN KEY ("organizationId", "superbillId", "reversesTransactionId") REFERENCES "BillingTransaction"("organizationId", "superbillId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;



-- ─────────────────────────────────────────────
-- Hand-written rules (not expressible in schema.prisma)
-- ─────────────────────────────────────────────

-- Fee schedule
ALTER TABLE "FeeScheduleItem"
  ADD CONSTRAINT "FeeScheduleItem_cptCode_check"
    CHECK ("cptCode" ~ '^([0-9]{4}[0-9A-Z]|[A-Z][0-9]{4})$'),
  ADD CONSTRAINT "FeeScheduleItem_modifier_check"
    CHECK ("modifier" IS NULL OR "modifier" ~ '^[0-9A-Z]{2}$'),
  ADD CONSTRAINT "FeeScheduleItem_description_check"
    CHECK ("description" ~ '\S'),
  ADD CONSTRAINT "FeeScheduleItem_standardFeeCents_check"
    CHECK ("standardFeeCents" >= 0);

CREATE UNIQUE INDEX "FeeScheduleItem_active_code_key"
  ON "FeeScheduleItem" ("organizationId", "cptCode", (coalesce("modifier", '')))
  WHERE "deletedAt" IS NULL AND "isActive";

-- Claim header
ALTER TABLE "Superbill"
  ADD CONSTRAINT "Superbill_claimNumber_check"
    CHECK ("claimNumber" ~ '^CLM-[0-9]{6,}$'),
  ADD CONSTRAINT "Superbill_payerNameSnapshot_check"
    CHECK ("payerNameSnapshot" ~ '\S'),
  ADD CONSTRAINT "Superbill_placeOfServiceCode_check"
    CHECK ("placeOfServiceCode" ~ '^[0-9]{2}$'),
  ADD CONSTRAINT "Superbill_secondaryInsurance_check"
    CHECK ("secondaryInsuranceId" IS NULL
        OR ("primaryInsuranceId" IS NOT NULL AND "secondaryInsuranceId" <> "primaryInsuranceId")),
  ADD CONSTRAINT "Superbill_submittedAt_check"
    CHECK (CASE
      WHEN "status" IN ('DRAFT', 'READY_TO_SUBMIT') THEN "submittedAt" IS NULL
      WHEN "status" IN ('SUBMITTED', 'ACCEPTED', 'DENIED') THEN "submittedAt" IS NOT NULL
      ELSE true
    END),
  ADD CONSTRAINT "Superbill_denialReason_check"
    CHECK ("status" <> 'DENIED' OR coalesce("denialReason" ~ '\S', false)),
  ADD CONSTRAINT "Superbill_paid_balance_check"
    CHECK ("status" <> 'PAID' OR "balanceDueCents" <= 0),
  -- A refund or reversal cannot take out more than was put in.
  ADD CONSTRAINT "Superbill_ledger_not_negative_check"
    CHECK ("insurancePaidCents" >= 0 AND "adjustmentCents" >= 0 AND "patientPaidCents" >= 0),
  ADD CONSTRAINT "Superbill_deleted_draft_check"
    CHECK ("deletedAt" IS NULL OR "status" = 'DRAFT');

-- One live claim per encounter. A voided or deleted claim can be replaced.
CREATE UNIQUE INDEX "Superbill_live_encounter_key"
  ON "Superbill" ("organizationId", "encounterId")
  WHERE "deletedAt" IS NULL AND "status" <> 'VOID';

-- Claim diagnoses
ALTER TABLE "SuperbillDiagnosis"
  ADD CONSTRAINT "SuperbillDiagnosis_icd10Code_check"
    CHECK ("icd10Code" ~ '^[A-Z][0-9][0-9A-Z](\.[0-9A-Z]{1,4})?$'),
  ADD CONSTRAINT "SuperbillDiagnosis_description_check"
    CHECK ("description" ~ '\S'),
  ADD CONSTRAINT "SuperbillDiagnosis_sequence_check"
    CHECK ("sequence" BETWEEN 1 AND 12);

CREATE UNIQUE INDEX "SuperbillDiagnosis_active_sequence_key"
  ON "SuperbillDiagnosis" ("organizationId", "superbillId", "sequence")
  WHERE "deletedAt" IS NULL;

CREATE UNIQUE INDEX "SuperbillDiagnosis_active_icd10Code_key"
  ON "SuperbillDiagnosis" ("organizationId", "superbillId", "icd10Code")
  WHERE "deletedAt" IS NULL;

-- Charge lines: same code formats as EncounterProcedure.
ALTER TABLE "SuperbillLineItem"
  ADD CONSTRAINT "SuperbillLineItem_sequence_check"
    CHECK ("sequence" BETWEEN 1 AND 50),
  ADD CONSTRAINT "SuperbillLineItem_cptCode_check"
    CHECK ("cptCode" ~ '^([0-9]{4}[0-9A-Z]|[A-Z][0-9]{4})$'),
  ADD CONSTRAINT "SuperbillLineItem_modifier_check"
    CHECK ("modifier" IS NULL OR "modifier" ~ '^[0-9A-Z]{2}(,[0-9A-Z]{2}){0,3}$'),
  ADD CONSTRAINT "SuperbillLineItem_description_check"
    CHECK ("description" ~ '\S'),
  ADD CONSTRAINT "SuperbillLineItem_diagnosisPointers_check"
    CHECK ("diagnosisPointers" IS NULL
        OR "diagnosisPointers" ~ '^([1-9]|1[0-2])(,([1-9]|1[0-2])){0,3}$'),
  ADD CONSTRAINT "SuperbillLineItem_units_check"
    CHECK ("units" >= 1),
  ADD CONSTRAINT "SuperbillLineItem_unitChargeCents_check"
    CHECK ("unitChargeCents" >= 0),
  ADD CONSTRAINT "SuperbillLineItem_lineTotalCents_check"
    CHECK ("lineTotalCents" = "units" * "unitChargeCents");

CREATE UNIQUE INDEX "SuperbillLineItem_active_sequence_key"
  ON "SuperbillLineItem" ("organizationId", "superbillId", "sequence")
  WHERE "deletedAt" IS NULL;

-- Ledger
ALTER TABLE "BillingTransaction"
  ADD CONSTRAINT "BillingTransaction_amountCents_check"
    CHECK ("amountCents" > 0),
  ADD CONSTRAINT "BillingTransaction_source_type_check"
    CHECK (CASE "type"
      WHEN 'PAYMENT' THEN "source" <> 'ADJUSTMENT'
      WHEN 'REFUND' THEN "source" <> 'ADJUSTMENT'
      WHEN 'CONTRACTUAL_ADJUSTMENT' THEN "source" <> 'PATIENT'
      WHEN 'WRITEOFF' THEN "source" = 'ADJUSTMENT'
    END);

-- Claims start as DRAFT from a signed encounter, are frozen once they leave
-- DRAFT, and always carry totals calculated here from the lines and ledger.
-- PostgreSQL locks the claim row before this trigger runs, and each query
-- below sees everything committed by then, so simultaneous payments cannot
-- leave a stale balance.
CREATE OR REPLACE FUNCTION "superbill_enforce_integrity"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  encounter_status "EncounterStatus";
  primary_coverage "CoverageType";
  has_transactions boolean;
  bad_line int;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW."status" <> 'DRAFT' THEN
      RAISE EXCEPTION 'Superbill must be created as DRAFT'
        USING ERRCODE = 'check_violation';
    END IF;

    -- A missing encounter is left to the foreign key.
    SELECT "status" INTO encounter_status
      FROM "Encounter"
      WHERE "organizationId" = NEW."organizationId" AND "id" = NEW."encounterId";
    IF FOUND AND encounter_status NOT IN ('SIGNED', 'AMENDED') THEN
      RAISE EXCEPTION 'Encounter % must be signed before it is billed', NEW."encounterId"
        USING ERRCODE = 'check_violation';
    END IF;
  ELSE
    IF (NEW."id", NEW."organizationId", NEW."patientId", NEW."encounterId", NEW."claimNumber", NEW."createdByUserId", NEW."createdAt")
       IS DISTINCT FROM
       (OLD."id", OLD."organizationId", OLD."patientId", OLD."encounterId", OLD."claimNumber", OLD."createdByUserId", OLD."createdAt") THEN
      RAISE EXCEPTION 'Superbill %: patient, encounter, claim number and creator cannot be changed', OLD."claimNumber"
        USING ERRCODE = 'check_violation';
    END IF;

    IF OLD."status" = 'VOID'
       AND to_jsonb(NEW) - ARRAY['notes', 'updatedAt'] IS DISTINCT FROM to_jsonb(OLD) - ARRAY['notes', 'updatedAt'] THEN
      RAISE EXCEPTION 'Superbill % is void and cannot be changed', OLD."claimNumber"
        USING ERRCODE = 'insufficient_privilege';
    END IF;

    IF OLD."status" NOT IN ('DRAFT', 'READY_TO_SUBMIT') AND NEW."status" IN ('DRAFT', 'READY_TO_SUBMIT') THEN
      RAISE EXCEPTION 'Superbill % cannot go back to %: void it and create a new claim', OLD."claimNumber", NEW."status"
        USING ERRCODE = 'check_violation';
    END IF;

    IF OLD."status" <> 'DRAFT'
       AND (NEW."providerId", NEW."locationId", NEW."primaryInsuranceId", NEW."payerNameSnapshot", NEW."memberIdSnapshot", NEW."placeOfServiceCode")
           IS DISTINCT FROM
           (OLD."providerId", OLD."locationId", OLD."primaryInsuranceId", OLD."payerNameSnapshot", OLD."memberIdSnapshot", OLD."placeOfServiceCode") THEN
      RAISE EXCEPTION 'Superbill % is not a draft: provider, location, primary payer and place of service cannot be changed', OLD."claimNumber"
        USING ERRCODE = 'insufficient_privilege';
    END IF;

    IF OLD."submittedAt" IS NOT NULL
       AND (NEW."submittedAt" IS NULL OR NEW."submittedAt" < OLD."submittedAt") THEN
      RAISE EXCEPTION 'Superbill %: submittedAt cannot be cleared or moved back', OLD."claimNumber"
        USING ERRCODE = 'check_violation';
    END IF;

    IF OLD."status" = 'DRAFT' AND NEW."status" NOT IN ('DRAFT', 'VOID') THEN
      IF NOT EXISTS (
        SELECT 1 FROM "SuperbillLineItem"
        WHERE "organizationId" = NEW."organizationId" AND "superbillId" = NEW."id" AND "deletedAt" IS NULL
      ) THEN
        RAISE EXCEPTION 'Superbill % needs at least one charge line', OLD."claimNumber"
          USING ERRCODE = 'check_violation';
      END IF;

      SELECT l."sequence" INTO bad_line
        FROM "SuperbillLineItem" l
        WHERE l."organizationId" = NEW."organizationId"
          AND l."superbillId" = NEW."id"
          AND l."deletedAt" IS NULL
          AND (l."diagnosisPointers" IS NULL OR EXISTS (
            SELECT 1 FROM unnest(string_to_array(l."diagnosisPointers", ',')) AS pointer
            WHERE NOT EXISTS (
              SELECT 1 FROM "SuperbillDiagnosis" d
              WHERE d."organizationId" = l."organizationId"
                AND d."superbillId" = l."superbillId"
                AND d."deletedAt" IS NULL
                AND d."sequence" = pointer::int
            )
          ))
        ORDER BY l."sequence"
        LIMIT 1;
      IF bad_line IS NOT NULL THEN
        RAISE EXCEPTION 'Superbill %: line % must point to a diagnosis on the claim', OLD."claimNumber", bad_line
          USING ERRCODE = 'check_violation';
      END IF;
    END IF;
  END IF;

  -- A missing policy is left to the foreign key.
  IF NEW."primaryInsuranceId" IS NOT NULL AND NOT coalesce(NEW."memberIdSnapshot" ~ '\S', false) THEN
    SELECT "coverageType" INTO primary_coverage
      FROM "PatientInsurance"
      WHERE "organizationId" = NEW."organizationId" AND "id" = NEW."primaryInsuranceId";
    IF FOUND AND primary_coverage <> 'SELF_PAY' THEN
      RAISE EXCEPTION 'Superbill % needs the member ID of its primary policy', NEW."claimNumber"
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  -- Totals. Any value the app sends is replaced.
  SELECT coalesce(sum("lineTotalCents"), 0) INTO NEW."totalChargeCents"
    FROM "SuperbillLineItem"
    WHERE "organizationId" = NEW."organizationId" AND "superbillId" = NEW."id" AND "deletedAt" IS NULL;

  -- Refunds count against payments, and a reversal flips its original's sign.
  SELECT
      coalesce(sum(signed.amount) FILTER (WHERE signed."type" IN ('PAYMENT', 'REFUND') AND signed."source" <> 'PATIENT'), 0),
      coalesce(sum(signed.amount) FILTER (WHERE signed."type" IN ('CONTRACTUAL_ADJUSTMENT', 'WRITEOFF')), 0),
      coalesce(sum(signed.amount) FILTER (WHERE signed."type" IN ('PAYMENT', 'REFUND') AND signed."source" = 'PATIENT'), 0),
      count(*) > 0
    INTO NEW."insurancePaidCents", NEW."adjustmentCents", NEW."patientPaidCents", has_transactions
    FROM (
      SELECT "type", "source",
             "amountCents"
               * CASE WHEN "type" = 'REFUND' THEN -1 ELSE 1 END
               * CASE WHEN "reversesTransactionId" IS NULL THEN 1 ELSE -1 END AS amount
      FROM "BillingTransaction"
      WHERE "organizationId" = NEW."organizationId" AND "superbillId" = NEW."id"
    ) AS signed;

  IF NEW."status" = 'VOID' THEN
    IF NEW."insurancePaidCents" <> 0 OR NEW."adjustmentCents" <> 0 OR NEW."patientPaidCents" <> 0 THEN
      RAISE EXCEPTION 'Superbill % has payments or adjustments: refund or reverse them before voiding it', NEW."claimNumber"
        USING ERRCODE = 'check_violation';
    END IF;
    NEW."balanceDueCents" := 0;
  ELSE
    NEW."balanceDueCents" := NEW."totalChargeCents" - NEW."insurancePaidCents" - NEW."adjustmentCents" - NEW."patientPaidCents";
  END IF;

  IF NEW."deletedAt" IS NOT NULL AND has_transactions THEN
    RAISE EXCEPTION 'Superbill % has transactions and cannot be deleted: void it instead', NEW."claimNumber"
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER "Superbill_enforce_integrity"
  BEFORE INSERT OR UPDATE ON "Superbill"
  FOR EACH ROW
  EXECUTE FUNCTION "superbill_enforce_integrity"();

-- Diagnoses and lines can change only while the claim is a live draft.
-- Locking the claim stops a line being changed while the claim is submitted.
CREATE OR REPLACE FUNCTION "superbill_child_require_draft"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  claim record;
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW."organizationId" <> OLD."organizationId"
                           OR NEW."superbillId" <> OLD."superbillId") THEN
    RAISE EXCEPTION '% % cannot be moved to another claim', TG_TABLE_NAME, OLD."id"
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT "claimNumber", "status", "deletedAt" INTO claim
    FROM "Superbill"
    WHERE "organizationId" = NEW."organizationId" AND "id" = NEW."superbillId"
    FOR NO KEY UPDATE;

  -- A missing claim is left to the foreign key.
  IF FOUND AND (claim."status" <> 'DRAFT' OR claim."deletedAt" IS NOT NULL) THEN
    RAISE EXCEPTION 'Superbill % is not a live draft: % cannot be changed', claim."claimNumber", TG_TABLE_NAME
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "SuperbillDiagnosis_require_draft"
  BEFORE INSERT OR UPDATE ON "SuperbillDiagnosis"
  FOR EACH ROW
  EXECUTE FUNCTION "superbill_child_require_draft"();

CREATE TRIGGER "SuperbillLineItem_require_draft"
  BEFORE INSERT OR UPDATE ON "SuperbillLineItem"
  FOR EACH ROW
  EXECUTE FUNCTION "superbill_child_require_draft"();

-- Ledger entries lock the claim until the transaction ends, so entries on one
-- claim are saved one at a time. The database sets createdAt.
CREATE OR REPLACE FUNCTION "billing_transaction_before_insert"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  claim record;
  original record;
BEGIN
  SELECT "claimNumber", "status", "submittedAt", "deletedAt" INTO claim
    FROM "Superbill"
    WHERE "organizationId" = NEW."organizationId" AND "id" = NEW."superbillId"
    FOR NO KEY UPDATE;

  -- A missing claim is left to the foreign key.
  IF FOUND THEN
    IF claim."status" = 'VOID' OR claim."deletedAt" IS NOT NULL THEN
      RAISE EXCEPTION 'Superbill % is void or deleted: nothing can be posted to it', claim."claimNumber"
        USING ERRCODE = 'check_violation';
    END IF;
    IF NEW."source" IN ('INSURANCE_PRIMARY', 'INSURANCE_SECONDARY') AND claim."submittedAt" IS NULL THEN
      RAISE EXCEPTION 'Superbill % has not been submitted: insurance entries cannot be posted yet', claim."claimNumber"
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  IF NEW."reversesTransactionId" IS NOT NULL THEN
    SELECT "source", "type", "amountCents", "reversesTransactionId" INTO original
      FROM "BillingTransaction"
      WHERE "organizationId" = NEW."organizationId"
        AND "superbillId" = NEW."superbillId"
        AND "id" = NEW."reversesTransactionId";
    IF FOUND THEN
      IF original."reversesTransactionId" IS NOT NULL THEN
        RAISE EXCEPTION 'A reversal cannot be reversed: record the entry again instead'
          USING ERRCODE = 'check_violation';
      END IF;
      IF (NEW."source", NEW."type", NEW."amountCents")
         IS DISTINCT FROM (original."source", original."type", original."amountCents") THEN
        RAISE EXCEPTION 'A reversal must have the same source, type and amount as the original'
          USING ERRCODE = 'check_violation';
      END IF;
    END IF;
  END IF;

  NEW."createdAt" := clock_timestamp();
  RETURN NEW;
END;
$$;

CREATE TRIGGER "BillingTransaction_before_insert"
  BEFORE INSERT ON "BillingTransaction"
  FOR EACH ROW
  EXECUTE FUNCTION "billing_transaction_before_insert"();

-- Touching the claim makes superbill_enforce_integrity recalculate its totals.
CREATE OR REPLACE FUNCTION "superbill_refresh_totals"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  UPDATE "Superbill"
    SET "updatedAt" = clock_timestamp()
    WHERE "organizationId" = NEW."organizationId" AND "id" = NEW."superbillId";
  RETURN NULL;
END;
$$;

CREATE TRIGGER "SuperbillDiagnosis_refresh_claim"
  AFTER INSERT OR UPDATE ON "SuperbillDiagnosis"
  FOR EACH ROW EXECUTE FUNCTION "superbill_refresh_totals"();
CREATE TRIGGER "SuperbillLineItem_refresh_claim"
  AFTER INSERT OR UPDATE ON "SuperbillLineItem"
  FOR EACH ROW EXECUTE FUNCTION "superbill_refresh_totals"();
CREATE TRIGGER "BillingTransaction_refresh_claim"
  AFTER INSERT ON "BillingTransaction"
  FOR EACH ROW EXECUTE FUNCTION "superbill_refresh_totals"();

-- The ledger is append-only.
CREATE OR REPLACE FUNCTION "billing_transaction_block_modification"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'BillingTransaction is append-only: % is not allowed, add a reversal instead', TG_OP
    USING ERRCODE = 'insufficient_privilege';
END;
$$;

CREATE TRIGGER "BillingTransaction_block_update_delete"
  BEFORE UPDATE OR DELETE ON "BillingTransaction"
  FOR EACH ROW EXECUTE FUNCTION "billing_transaction_block_modification"();
CREATE TRIGGER "BillingTransaction_block_truncate"
  BEFORE TRUNCATE ON "BillingTransaction"
  FOR EACH STATEMENT EXECUTE FUNCTION "billing_transaction_block_modification"();

-- Soft-delete only: block hard DELETE and TRUNCATE (function from the
-- patient_registry migration).
CREATE TRIGGER "FeeScheduleItem_block_delete"
  BEFORE DELETE ON "FeeScheduleItem" FOR EACH ROW EXECUTE FUNCTION "block_hard_delete"();
CREATE TRIGGER "FeeScheduleItem_block_truncate"
  BEFORE TRUNCATE ON "FeeScheduleItem" FOR EACH STATEMENT EXECUTE FUNCTION "block_hard_delete"();

CREATE TRIGGER "Superbill_block_delete"
  BEFORE DELETE ON "Superbill" FOR EACH ROW EXECUTE FUNCTION "block_hard_delete"();
CREATE TRIGGER "Superbill_block_truncate"
  BEFORE TRUNCATE ON "Superbill" FOR EACH STATEMENT EXECUTE FUNCTION "block_hard_delete"();

CREATE TRIGGER "SuperbillDiagnosis_block_delete"
  BEFORE DELETE ON "SuperbillDiagnosis" FOR EACH ROW EXECUTE FUNCTION "block_hard_delete"();
CREATE TRIGGER "SuperbillDiagnosis_block_truncate"
  BEFORE TRUNCATE ON "SuperbillDiagnosis" FOR EACH STATEMENT EXECUTE FUNCTION "block_hard_delete"();

CREATE TRIGGER "SuperbillLineItem_block_delete"
  BEFORE DELETE ON "SuperbillLineItem" FOR EACH ROW EXECUTE FUNCTION "block_hard_delete"();
CREATE TRIGGER "SuperbillLineItem_block_truncate"
  BEFORE TRUNCATE ON "SuperbillLineItem" FOR EACH STATEMENT EXECUTE FUNCTION "block_hard_delete"();
