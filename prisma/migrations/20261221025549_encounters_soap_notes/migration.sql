-- CreateEnum
CREATE TYPE "VisitType" AS ENUM ('NEW_PATIENT', 'ESTABLISHED_PATIENT', 'URGENT_CARE', 'TELEHEALTH', 'FOLLOW_UP', 'ANNUAL_PHYSICAL');

-- CreateEnum
CREATE TYPE "EncounterStatus" AS ENUM ('DRAFT', 'SIGNED', 'AMENDED');

-- CreateTable
CREATE TABLE "Encounter" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "locationId" UUID NOT NULL,
    "providerId" UUID NOT NULL,
    "encounterDate" TIMESTAMPTZ(6) NOT NULL,
    "visitType" "VisitType" NOT NULL,
    "status" "EncounterStatus" NOT NULL DEFAULT 'DRAFT',
    "chiefComplaint" VARCHAR(500),
    "subjective" TEXT,
    "objective" TEXT,
    "assessment" TEXT,
    "plan" TEXT,
    "signedAt" TIMESTAMPTZ(6),
    "signedByUserId" UUID,
    "amendedAt" TIMESTAMPTZ(6),
    "amendmentReason" VARCHAR(500),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "Encounter_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EncounterDiagnosis" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "encounterId" UUID NOT NULL,
    "icd10Code" VARCHAR(8) NOT NULL,
    "description" VARCHAR(300) NOT NULL,
    "sequence" SMALLINT NOT NULL,
    "addToProblemList" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "EncounterDiagnosis_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EncounterProcedure" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "encounterId" UUID NOT NULL,
    "cptCode" VARCHAR(5) NOT NULL,
    "modifier" VARCHAR(11),
    "description" VARCHAR(300) NOT NULL,
    "units" SMALLINT NOT NULL DEFAULT 1,
    "linkedDiagnosisSequence" VARCHAR(11),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "EncounterProcedure_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EncounterAmendment" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "encounterId" UUID NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "amendmentText" TEXT NOT NULL,
    "amendedByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EncounterAmendment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Encounter_organizationId_patientId_encounterDate_idx" ON "Encounter"("organizationId", "patientId", "encounterDate" DESC);

-- CreateIndex
CREATE INDEX "Encounter_organizationId_providerId_status_encounterDate_idx" ON "Encounter"("organizationId", "providerId", "status", "encounterDate" DESC);

-- CreateIndex
CREATE INDEX "Encounter_organizationId_locationId_encounterDate_idx" ON "Encounter"("organizationId", "locationId", "encounterDate" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "Encounter_organizationId_id_key" ON "Encounter"("organizationId", "id");

-- CreateIndex
CREATE INDEX "EncounterDiagnosis_organizationId_encounterId_idx" ON "EncounterDiagnosis"("organizationId", "encounterId");

-- CreateIndex
CREATE INDEX "EncounterDiagnosis_organizationId_icd10Code_idx" ON "EncounterDiagnosis"("organizationId", "icd10Code");

-- CreateIndex
CREATE UNIQUE INDEX "EncounterDiagnosis_organizationId_id_key" ON "EncounterDiagnosis"("organizationId", "id");

-- CreateIndex
CREATE INDEX "EncounterProcedure_organizationId_encounterId_idx" ON "EncounterProcedure"("organizationId", "encounterId");

-- CreateIndex
CREATE INDEX "EncounterProcedure_organizationId_cptCode_idx" ON "EncounterProcedure"("organizationId", "cptCode");

-- CreateIndex
CREATE UNIQUE INDEX "EncounterProcedure_organizationId_id_key" ON "EncounterProcedure"("organizationId", "id");

-- CreateIndex
CREATE INDEX "EncounterAmendment_organizationId_encounterId_createdAt_idx" ON "EncounterAmendment"("organizationId", "encounterId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "EncounterAmendment_organizationId_id_key" ON "EncounterAmendment"("organizationId", "id");

-- AddForeignKey
ALTER TABLE "Encounter" ADD CONSTRAINT "Encounter_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Encounter" ADD CONSTRAINT "Encounter_organizationId_patientId_fkey" FOREIGN KEY ("organizationId", "patientId") REFERENCES "Patient"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Encounter" ADD CONSTRAINT "Encounter_organizationId_locationId_fkey" FOREIGN KEY ("organizationId", "locationId") REFERENCES "ClinicLocation"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Encounter" ADD CONSTRAINT "Encounter_organizationId_providerId_fkey" FOREIGN KEY ("organizationId", "providerId") REFERENCES "User"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Encounter" ADD CONSTRAINT "Encounter_organizationId_signedByUserId_fkey" FOREIGN KEY ("organizationId", "signedByUserId") REFERENCES "User"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EncounterDiagnosis" ADD CONSTRAINT "EncounterDiagnosis_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EncounterDiagnosis" ADD CONSTRAINT "EncounterDiagnosis_organizationId_encounterId_fkey" FOREIGN KEY ("organizationId", "encounterId") REFERENCES "Encounter"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EncounterProcedure" ADD CONSTRAINT "EncounterProcedure_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EncounterProcedure" ADD CONSTRAINT "EncounterProcedure_organizationId_encounterId_fkey" FOREIGN KEY ("organizationId", "encounterId") REFERENCES "Encounter"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EncounterAmendment" ADD CONSTRAINT "EncounterAmendment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EncounterAmendment" ADD CONSTRAINT "EncounterAmendment_organizationId_encounterId_fkey" FOREIGN KEY ("organizationId", "encounterId") REFERENCES "Encounter"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EncounterAmendment" ADD CONSTRAINT "EncounterAmendment_organizationId_amendedByUserId_fkey" FOREIGN KEY ("organizationId", "amendedByUserId") REFERENCES "User"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ─────────────────────────────────────────────
-- Hand-written rules (not expressible in schema.prisma)
-- ─────────────────────────────────────────────

-- Encounter: sign-off and amendment fields always agree with the status.
ALTER TABLE "Encounter"
  ADD CONSTRAINT "Encounter_signoff_check"
    CHECK (("status" = 'DRAFT') = ("signedAt" IS NULL)
       AND ("signedAt" IS NULL) = ("signedByUserId" IS NULL)),
  ADD CONSTRAINT "Encounter_amended_check"
    CHECK (("status" = 'AMENDED') = ("amendedAt" IS NOT NULL)
       AND ("amendedAt" IS NULL) = ("amendmentReason" IS NULL)),
  ADD CONSTRAINT "Encounter_signed_content_check"
    CHECK ("status" = 'DRAFT' OR (
      coalesce("chiefComplaint" ~ '\S', false)
      AND coalesce("assessment" ~ '\S', false)
      AND coalesce("plan" ~ '\S', false))),
  ADD CONSTRAINT "Encounter_signed_not_deleted_check"
    CHECK ("status" = 'DRAFT' OR "deletedAt" IS NULL);

-- Diagnoses
ALTER TABLE "EncounterDiagnosis"
  ADD CONSTRAINT "EncounterDiagnosis_icd10Code_check"
    CHECK ("icd10Code" ~ '^[A-Z][0-9][0-9A-Z](\.[0-9A-Z]{1,4})?$'),
  ADD CONSTRAINT "EncounterDiagnosis_description_check"
    CHECK ("description" ~ '\S'),
  ADD CONSTRAINT "EncounterDiagnosis_sequence_check"
    CHECK ("sequence" BETWEEN 1 AND 12);

CREATE UNIQUE INDEX "EncounterDiagnosis_active_sequence_key"
  ON "EncounterDiagnosis" ("organizationId", "encounterId", "sequence")
  WHERE "deletedAt" IS NULL;

CREATE UNIQUE INDEX "EncounterDiagnosis_active_icd10Code_key"
  ON "EncounterDiagnosis" ("organizationId", "encounterId", "icd10Code")
  WHERE "deletedAt" IS NULL;

-- Procedures: CPT (99213, 0001F) or HCPCS (G0439); up to 4 modifiers and
-- 4 diagnosis pointers, comma-separated without spaces.
ALTER TABLE "EncounterProcedure"
  ADD CONSTRAINT "EncounterProcedure_cptCode_check"
    CHECK ("cptCode" ~ '^([0-9]{4}[0-9A-Z]|[A-Z][0-9]{4})$'),
  ADD CONSTRAINT "EncounterProcedure_modifier_check"
    CHECK ("modifier" IS NULL OR "modifier" ~ '^[0-9A-Z]{2}(,[0-9A-Z]{2}){0,3}$'),
  ADD CONSTRAINT "EncounterProcedure_description_check"
    CHECK ("description" ~ '\S'),
  ADD CONSTRAINT "EncounterProcedure_units_check"
    CHECK ("units" >= 1),
  ADD CONSTRAINT "EncounterProcedure_linkedDiagnosisSequence_check"
    CHECK ("linkedDiagnosisSequence" IS NULL
        OR "linkedDiagnosisSequence" ~ '^([1-9]|1[0-2])(,([1-9]|1[0-2])){0,3}$');

-- Amendments
ALTER TABLE "EncounterAmendment"
  ADD CONSTRAINT "EncounterAmendment_reason_check"
    CHECK ("reason" ~ '\S'),
  ADD CONSTRAINT "EncounterAmendment_amendmentText_check"
    CHECK ("amendmentText" ~ '\S');

-- Encounters start as DRAFT, never move to another patient, and are frozen
-- once signed. The only change allowed on a signed encounter is the amendment
-- summary, and only when it matches the latest EncounterAmendment row.
CREATE OR REPLACE FUNCTION "encounter_enforce_integrity"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  summary_fields constant text[] := ARRAY['status', 'amendedAt', 'amendmentReason', 'updatedAt'];
  latest record;
  bad_pointer text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW."status" <> 'DRAFT' THEN
      RAISE EXCEPTION 'Encounter must be created as DRAFT'
        USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW."organizationId" <> OLD."organizationId" OR NEW."patientId" <> OLD."patientId" THEN
    RAISE EXCEPTION 'Encounter % cannot be moved to another patient or organization', OLD."id"
      USING ERRCODE = 'check_violation';
  END IF;

  IF OLD."status" = 'DRAFT' THEN
    IF NEW."status" = 'AMENDED' THEN
      RAISE EXCEPTION 'Encounter % must be signed before it is amended', OLD."id"
        USING ERRCODE = 'check_violation';
    END IF;
    IF NEW."status" = 'SIGNED' THEN
      SELECT pointer INTO bad_pointer
        FROM "EncounterProcedure" p,
             unnest(string_to_array(p."linkedDiagnosisSequence", ',')) AS pointer
        WHERE p."organizationId" = NEW."organizationId"
          AND p."encounterId" = NEW."id"
          AND p."deletedAt" IS NULL
          AND NOT EXISTS (
            SELECT 1 FROM "EncounterDiagnosis" d
            WHERE d."organizationId" = p."organizationId"
              AND d."encounterId" = p."encounterId"
              AND d."deletedAt" IS NULL
              AND d."sequence" = pointer::int
          )
        LIMIT 1;
      IF bad_pointer IS NOT NULL THEN
        RAISE EXCEPTION 'Encounter % cannot be signed: a procedure points to diagnosis %, which is not on the visit',
          OLD."id", bad_pointer
          USING ERRCODE = 'check_violation';
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  -- Signed or amended from here on.
  IF to_jsonb(NEW) - summary_fields IS DISTINCT FROM to_jsonb(OLD) - summary_fields THEN
    RAISE EXCEPTION 'Encounter % is signed and cannot be changed: add an EncounterAmendment instead', OLD."id"
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF (NEW."status", NEW."amendedAt", NEW."amendmentReason")
     IS DISTINCT FROM (OLD."status", OLD."amendedAt", OLD."amendmentReason") THEN
    SELECT "createdAt", "reason" INTO latest
      FROM "EncounterAmendment"
      WHERE "organizationId" = OLD."organizationId" AND "encounterId" = OLD."id"
      ORDER BY "createdAt" DESC
      LIMIT 1;
    IF NOT FOUND
       OR NEW."status" <> 'AMENDED'
       OR NEW."amendedAt" IS DISTINCT FROM latest."createdAt"
       OR NEW."amendmentReason" IS DISTINCT FROM latest."reason" THEN
      RAISE EXCEPTION 'Encounter % is signed: its status changes only by adding an EncounterAmendment', OLD."id"
        USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER "Encounter_enforce_integrity"
  BEFORE INSERT OR UPDATE ON "Encounter"
  FOR EACH ROW
  EXECUTE FUNCTION "encounter_enforce_integrity"();

-- Diagnoses and procedures can change only while the encounter is a draft.
-- Locking the encounter stops a code being added while the note is signed.
CREATE OR REPLACE FUNCTION "encounter_child_require_draft"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  encounter_status "EncounterStatus";
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW."organizationId" <> OLD."organizationId"
                           OR NEW."encounterId" <> OLD."encounterId") THEN
    RAISE EXCEPTION '% % cannot be moved to another encounter', TG_TABLE_NAME, OLD."id"
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT "status" INTO encounter_status
    FROM "Encounter"
    WHERE "organizationId" = NEW."organizationId" AND "id" = NEW."encounterId"
    FOR NO KEY UPDATE;

  -- A missing encounter is left to the foreign key.
  IF FOUND AND encounter_status <> 'DRAFT' THEN
    RAISE EXCEPTION 'Encounter % is signed: % cannot be changed', NEW."encounterId", TG_TABLE_NAME
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "EncounterDiagnosis_require_draft"
  BEFORE INSERT OR UPDATE ON "EncounterDiagnosis"
  FOR EACH ROW
  EXECUTE FUNCTION "encounter_child_require_draft"();

CREATE TRIGGER "EncounterProcedure_require_draft"
  BEFORE INSERT OR UPDATE ON "EncounterProcedure"
  FOR EACH ROW
  EXECUTE FUNCTION "encounter_child_require_draft"();

-- Amendments need a signed encounter. The database sets the time, so an
-- amendment cannot be backdated and the latest one is always the newest.
CREATE OR REPLACE FUNCTION "encounter_amendment_before_insert"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  encounter_status "EncounterStatus";
BEGIN
  SELECT "status" INTO encounter_status
    FROM "Encounter"
    WHERE "organizationId" = NEW."organizationId" AND "id" = NEW."encounterId"
    FOR NO KEY UPDATE;

  IF FOUND AND encounter_status = 'DRAFT' THEN
    RAISE EXCEPTION 'Encounter % is a draft: only signed encounters can be amended', NEW."encounterId"
      USING ERRCODE = 'check_violation';
  END IF;

  NEW."createdAt" := clock_timestamp();
  RETURN NEW;
END;
$$;

CREATE TRIGGER "EncounterAmendment_before_insert"
  BEFORE INSERT ON "EncounterAmendment"
  FOR EACH ROW
  EXECUTE FUNCTION "encounter_amendment_before_insert"();

-- Copy the new amendment's time and reason to the encounter.
CREATE OR REPLACE FUNCTION "encounter_amendment_after_insert"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  UPDATE "Encounter"
    SET "status" = 'AMENDED',
        "amendedAt" = NEW."createdAt",
        "amendmentReason" = NEW."reason",
        "updatedAt" = NEW."createdAt"
    WHERE "organizationId" = NEW."organizationId" AND "id" = NEW."encounterId";
  RETURN NULL;
END;
$$;

CREATE TRIGGER "EncounterAmendment_after_insert"
  AFTER INSERT ON "EncounterAmendment"
  FOR EACH ROW
  EXECUTE FUNCTION "encounter_amendment_after_insert"();

-- Amendments are append-only.
CREATE OR REPLACE FUNCTION "encounter_amendment_block_modification"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'EncounterAmendment is append-only: % is not allowed', TG_OP
    USING ERRCODE = 'insufficient_privilege';
END;
$$;

CREATE TRIGGER "EncounterAmendment_block_update_delete"
  BEFORE UPDATE OR DELETE ON "EncounterAmendment"
  FOR EACH ROW EXECUTE FUNCTION "encounter_amendment_block_modification"();
CREATE TRIGGER "EncounterAmendment_block_truncate"
  BEFORE TRUNCATE ON "EncounterAmendment"
  FOR EACH STATEMENT EXECUTE FUNCTION "encounter_amendment_block_modification"();

-- Soft-delete only: block hard DELETE and TRUNCATE (function from the
-- patient_registry migration).
CREATE TRIGGER "Encounter_block_delete"
  BEFORE DELETE ON "Encounter" FOR EACH ROW EXECUTE FUNCTION "block_hard_delete"();
CREATE TRIGGER "Encounter_block_truncate"
  BEFORE TRUNCATE ON "Encounter" FOR EACH STATEMENT EXECUTE FUNCTION "block_hard_delete"();

CREATE TRIGGER "EncounterDiagnosis_block_delete"
  BEFORE DELETE ON "EncounterDiagnosis" FOR EACH ROW EXECUTE FUNCTION "block_hard_delete"();
CREATE TRIGGER "EncounterDiagnosis_block_truncate"
  BEFORE TRUNCATE ON "EncounterDiagnosis" FOR EACH STATEMENT EXECUTE FUNCTION "block_hard_delete"();

CREATE TRIGGER "EncounterProcedure_block_delete"
  BEFORE DELETE ON "EncounterProcedure" FOR EACH ROW EXECUTE FUNCTION "block_hard_delete"();
CREATE TRIGGER "EncounterProcedure_block_truncate"
  BEFORE TRUNCATE ON "EncounterProcedure" FOR EACH STATEMENT EXECUTE FUNCTION "block_hard_delete"();
