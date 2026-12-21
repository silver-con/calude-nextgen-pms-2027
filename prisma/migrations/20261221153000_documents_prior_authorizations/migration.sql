-- CreateEnum
CREATE TYPE "DocumentCategory" AS ENUM ('INSURANCE_CARD', 'REFERRAL', 'IMAGING_REPORT', 'EXTERNAL_LAB', 'CONSENT_FORM', 'OTHER');

-- CreateEnum
CREATE TYPE "PriorAuthorizationStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'PENDING_INFO', 'APPROVED', 'DENIED', 'EXPIRED');

-- CreateTable
CREATE TABLE "PatientDocument" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "encounterId" UUID,
    "title" VARCHAR(200) NOT NULL,
    "category" "DocumentCategory" NOT NULL,
    "documentDate" DATE NOT NULL,
    "notes" VARCHAR(1000),
    "fileName" VARCHAR(255) NOT NULL,
    "mimeType" VARCHAR(100) NOT NULL,
    "fileSizeBytes" INTEGER NOT NULL,
    "storageKey" VARCHAR(255) NOT NULL,
    "uploadedByUserId" UUID NOT NULL,
    "reviewedByUserId" UUID,
    "reviewedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "PatientDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PriorAuthorization" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "patientInsuranceId" UUID,
    "orderingProviderId" UUID NOT NULL,
    "serviceDescription" VARCHAR(300) NOT NULL,
    "cptCodes" VARCHAR(100),
    "icd10Codes" VARCHAR(100) NOT NULL,
    "payerNameSnapshot" VARCHAR(200) NOT NULL,
    "authNumber" VARCHAR(100),
    "referenceNumber" VARCHAR(100),
    "status" "PriorAuthorizationStatus" NOT NULL DEFAULT 'DRAFT',
    "submittedAt" TIMESTAMPTZ(6),
    "decisionDate" DATE,
    "effectiveDate" DATE,
    "expirationDate" DATE,
    "approvedUnits" INTEGER,
    "usedUnits" INTEGER NOT NULL DEFAULT 0,
    "denialReason" VARCHAR(500),
    "notes" VARCHAR(1000),
    "createdByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "PriorAuthorization_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PatientDocument_storageKey_key" ON "PatientDocument"("storageKey");

-- CreateIndex
CREATE INDEX "PatientDocument_organizationId_patientId_documentDate_idx" ON "PatientDocument"("organizationId", "patientId", "documentDate" DESC);

-- CreateIndex
CREATE INDEX "PatientDocument_organizationId_encounterId_idx" ON "PatientDocument"("organizationId", "encounterId");

-- CreateIndex
CREATE UNIQUE INDEX "PatientDocument_organizationId_id_key" ON "PatientDocument"("organizationId", "id");

-- CreateIndex
CREATE INDEX "PriorAuthorization_organizationId_patientId_createdAt_idx" ON "PriorAuthorization"("organizationId", "patientId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "PriorAuthorization_organizationId_patientInsuranceId_idx" ON "PriorAuthorization"("organizationId", "patientInsuranceId");

-- CreateIndex
CREATE INDEX "PriorAuthorization_organizationId_status_expirationDate_idx" ON "PriorAuthorization"("organizationId", "status", "expirationDate");

-- CreateIndex
CREATE UNIQUE INDEX "PriorAuthorization_organizationId_id_key" ON "PriorAuthorization"("organizationId", "id");

-- AddForeignKey
ALTER TABLE "PatientDocument" ADD CONSTRAINT "PatientDocument_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PatientDocument" ADD CONSTRAINT "PatientDocument_organizationId_patientId_fkey" FOREIGN KEY ("organizationId", "patientId") REFERENCES "Patient"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PatientDocument" ADD CONSTRAINT "PatientDocument_organizationId_patientId_encounterId_fkey" FOREIGN KEY ("organizationId", "patientId", "encounterId") REFERENCES "Encounter"("organizationId", "patientId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PatientDocument" ADD CONSTRAINT "PatientDocument_organizationId_uploadedByUserId_fkey" FOREIGN KEY ("organizationId", "uploadedByUserId") REFERENCES "User"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PatientDocument" ADD CONSTRAINT "PatientDocument_organizationId_reviewedByUserId_fkey" FOREIGN KEY ("organizationId", "reviewedByUserId") REFERENCES "User"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PriorAuthorization" ADD CONSTRAINT "PriorAuthorization_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PriorAuthorization" ADD CONSTRAINT "PriorAuthorization_organizationId_patientId_fkey" FOREIGN KEY ("organizationId", "patientId") REFERENCES "Patient"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PriorAuthorization" ADD CONSTRAINT "PriorAuthorization_organizationId_patientId_patientInsuran_fkey" FOREIGN KEY ("organizationId", "patientId", "patientInsuranceId") REFERENCES "PatientInsurance"("organizationId", "patientId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PriorAuthorization" ADD CONSTRAINT "PriorAuthorization_organizationId_orderingProviderId_fkey" FOREIGN KEY ("organizationId", "orderingProviderId") REFERENCES "User"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PriorAuthorization" ADD CONSTRAINT "PriorAuthorization_organizationId_createdByUserId_fkey" FOREIGN KEY ("organizationId", "createdByUserId") REFERENCES "User"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;



-- ─────────────────────────────────────────────
-- Hand-written rules (not expressible in schema.prisma)
-- ─────────────────────────────────────────────

ALTER TABLE "PatientDocument"
  ADD CONSTRAINT "PatientDocument_required_text_check"
    CHECK ("title" ~ '\S' AND "fileName" ~ '\S'),
  ADD CONSTRAINT "PatientDocument_mimeType_check"
    CHECK ("mimeType" IN ('application/pdf', 'image/jpeg', 'image/png')),
  -- 1 byte to 25 MB.
  ADD CONSTRAINT "PatientDocument_fileSizeBytes_check"
    CHECK ("fileSizeBytes" BETWEEN 1 AND 26214400),
  -- "<organizationId>/<patientId>/<uuid>.<ext>", using this row's own
  -- organization and patient, with an extension that matches mimeType. This
  -- also rules out "..", absolute paths and names taken from the upload.
  ADD CONSTRAINT "PatientDocument_storageKey_check"
    CHECK ("storageKey" ~ (
      '^' || "organizationId"::text || '/' || "patientId"::text
      || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.'
      || CASE "mimeType"
           WHEN 'application/pdf' THEN 'pdf'
           WHEN 'image/jpeg' THEN 'jpg'
           ELSE 'png'
         END
      || '$')),
  ADD CONSTRAINT "PatientDocument_reviewed_check"
    CHECK (("reviewedAt" IS NULL) = ("reviewedByUserId" IS NULL));

ALTER TABLE "PriorAuthorization"
  ADD CONSTRAINT "PriorAuthorization_required_text_check"
    CHECK ("serviceDescription" ~ '\S' AND "payerNameSnapshot" ~ '\S'),
  -- One or more codes separated by ", ", e.g. "97110, 97140".
  ADD CONSTRAINT "PriorAuthorization_cptCodes_check"
    CHECK ("cptCodes" IS NULL
           OR "cptCodes" ~ '^([0-9]{4}[0-9A-Z]|[A-Z][0-9]{4})(, ([0-9]{4}[0-9A-Z]|[A-Z][0-9]{4}))*$'),
  ADD CONSTRAINT "PriorAuthorization_icd10Codes_check"
    CHECK ("icd10Codes" ~ '^[A-Z][0-9][0-9A-Z](\.[0-9A-Z]{1,4})?(, [A-Z][0-9][0-9A-Z](\.[0-9A-Z]{1,4})?)*$'),
  ADD CONSTRAINT "PriorAuthorization_submittedAt_check"
    CHECK (("status" = 'DRAFT') = ("submittedAt" IS NULL)),
  ADD CONSTRAINT "PriorAuthorization_approved_check"
    CHECK ("status" NOT IN ('APPROVED', 'EXPIRED')
           OR ("authNumber" IS NOT NULL AND "authNumber" ~ '\S'
               AND "decisionDate" IS NOT NULL
               AND "effectiveDate" IS NOT NULL
               AND "expirationDate" IS NOT NULL)),
  ADD CONSTRAINT "PriorAuthorization_denied_check"
    CHECK ("status" <> 'DENIED'
           OR ("denialReason" IS NOT NULL AND "denialReason" ~ '\S'
               AND "decisionDate" IS NOT NULL)),
  ADD CONSTRAINT "PriorAuthorization_validity_check"
    CHECK ("effectiveDate" IS NULL OR "expirationDate" IS NULL OR "expirationDate" >= "effectiveDate"),
  ADD CONSTRAINT "PriorAuthorization_units_check"
    CHECK ("usedUnits" >= 0
           AND ("approvedUnits" IS NULL OR ("approvedUnits" > 0 AND "usedUnits" <= "approvedUnits"))),
  ADD CONSTRAINT "PriorAuthorization_deleted_unused_check"
    CHECK ("deletedAt" IS NULL OR "usedUnits" = 0);

-- A stored file never changes and never moves to another patient. Title,
-- category, date, notes, visit link, review and deletedAt stay editable.
CREATE OR REPLACE FUNCTION "patient_document_enforce_integrity"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF (NEW."id", NEW."organizationId", NEW."patientId", NEW."fileName", NEW."mimeType",
      NEW."fileSizeBytes", NEW."storageKey", NEW."uploadedByUserId", NEW."createdAt")
     IS DISTINCT FROM
     (OLD."id", OLD."organizationId", OLD."patientId", OLD."fileName", OLD."mimeType",
      OLD."fileSizeBytes", OLD."storageKey", OLD."uploadedByUserId", OLD."createdAt") THEN
    RAISE EXCEPTION 'PatientDocument %: the patient, uploader and file cannot be changed; soft-delete it and upload again', OLD."id"
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "PatientDocument_enforce_integrity"
  BEFORE UPDATE ON "PatientDocument"
  FOR EACH ROW
  EXECUTE FUNCTION "patient_document_enforce_integrity"();

-- Status order. The fields each status needs are CHECKs above.
CREATE OR REPLACE FUNCTION "prior_authorization_enforce_integrity"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW."status" <> 'DRAFT' THEN
      RAISE EXCEPTION 'PriorAuthorization must be created as DRAFT'
        USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;

  IF (NEW."id", NEW."organizationId", NEW."patientId", NEW."createdByUserId", NEW."createdAt")
     IS DISTINCT FROM
     (OLD."id", OLD."organizationId", OLD."patientId", OLD."createdByUserId", OLD."createdAt") THEN
    RAISE EXCEPTION 'PriorAuthorization %: patient and creator cannot be changed', OLD."id"
      USING ERRCODE = 'check_violation';
  END IF;

  IF NEW."status" <> OLD."status" AND NOT (
    (OLD."status" = 'DRAFT' AND NEW."status" = 'SUBMITTED')
    OR (OLD."status" = 'SUBMITTED' AND NEW."status" IN ('PENDING_INFO', 'APPROVED', 'DENIED'))
    OR (OLD."status" = 'PENDING_INFO' AND NEW."status" = 'SUBMITTED')
    -- Undo an approval entered by mistake, or run out.
    OR (OLD."status" = 'APPROVED' AND NEW."status" IN ('SUBMITTED', 'EXPIRED'))
    -- Appeal.
    OR (OLD."status" = 'DENIED' AND NEW."status" = 'SUBMITTED')
    -- The payer extended it.
    OR (OLD."status" = 'EXPIRED' AND NEW."status" = 'APPROVED')
  ) THEN
    RAISE EXCEPTION 'PriorAuthorization % cannot go from % to %', OLD."id", OLD."status", NEW."status"
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "PriorAuthorization_enforce_integrity"
  BEFORE INSERT OR UPDATE ON "PriorAuthorization"
  FOR EACH ROW
  EXECUTE FUNCTION "prior_authorization_enforce_integrity"();

-- Soft-delete only: block hard DELETE and TRUNCATE (function from the
-- patient_registry migration).
CREATE TRIGGER "PatientDocument_block_delete"
  BEFORE DELETE ON "PatientDocument" FOR EACH ROW EXECUTE FUNCTION "block_hard_delete"();
CREATE TRIGGER "PatientDocument_block_truncate"
  BEFORE TRUNCATE ON "PatientDocument" FOR EACH STATEMENT EXECUTE FUNCTION "block_hard_delete"();

CREATE TRIGGER "PriorAuthorization_block_delete"
  BEFORE DELETE ON "PriorAuthorization" FOR EACH ROW EXECUTE FUNCTION "block_hard_delete"();
CREATE TRIGGER "PriorAuthorization_block_truncate"
  BEFORE TRUNCATE ON "PriorAuthorization" FOR EACH STATEMENT EXECUTE FUNCTION "block_hard_delete"();
