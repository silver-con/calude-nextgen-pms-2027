-- CreateEnum
CREATE TYPE "RoomType" AS ENUM ('EXAM', 'PROCEDURE', 'TRIAGE');

-- CreateEnum
CREATE TYPE "EncounterTaskType" AS ENUM ('PROCEDURE', 'INJECTION', 'LAB_DRAW', 'VITALS_RECHECK', 'PATIENT_EDUCATION');

-- CreateEnum
CREATE TYPE "TaskPriority" AS ENUM ('ROUTINE', 'STAT');

-- CreateEnum
CREATE TYPE "EncounterTaskStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "FrontDeskPaymentType" AS ENUM ('COPAY', 'PREVIOUS_BALANCE', 'TELEHEALTH_ADVANCE', 'SELF_PAY_DEPOSIT');

-- CreateEnum
CREATE TYPE "FrontDeskPaymentMethod" AS ENUM ('CARD', 'CASH', 'CHECK', 'ONLINE_PAYMENT_LINK');

-- CreateEnum
CREATE TYPE "FrontDeskPaymentStatus" AS ENUM ('PENDING_LINK', 'PAID', 'FAILED', 'REFUNDED');

-- AlterTable
ALTER TABLE "Appointment" ADD COLUMN     "roomId" UUID;

-- AlterTable
ALTER TABLE "BillingTransaction" ADD COLUMN     "frontDeskPaymentId" UUID;

-- CreateTable
CREATE TABLE "ClinicRoom" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "locationId" UUID NOT NULL,
    "name" VARCHAR(50) NOT NULL,
    "roomType" "RoomType" NOT NULL DEFAULT 'EXAM',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "ClinicRoom_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EncounterTask" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "encounterId" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "orderedByUserId" UUID NOT NULL,
    "assignedNurseId" UUID,
    "taskType" "EncounterTaskType" NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "instructions" VARCHAR(1000),
    "priority" "TaskPriority" NOT NULL DEFAULT 'ROUTINE',
    "status" "EncounterTaskStatus" NOT NULL DEFAULT 'PENDING',
    "completionNotes" VARCHAR(1000),
    "completedAt" TIMESTAMPTZ(6),
    "completedByUserId" UUID,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "EncounterTask_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FrontDeskPayment" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "appointmentId" UUID,
    "superbillId" UUID,
    "paymentType" "FrontDeskPaymentType" NOT NULL,
    "paymentMethod" "FrontDeskPaymentMethod" NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "status" "FrontDeskPaymentStatus" NOT NULL,
    "paymentLinkToken" VARCHAR(64),
    "paymentLinkExpiresAt" TIMESTAMPTZ(6),
    "externalReference" VARCHAR(255),
    "paidAt" TIMESTAMPTZ(6),
    "recordedByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "FrontDeskPayment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ClinicRoom_organizationId_id_key" ON "ClinicRoom"("organizationId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ClinicRoom_organizationId_locationId_id_key" ON "ClinicRoom"("organizationId", "locationId", "id");

-- CreateIndex
CREATE INDEX "EncounterTask_organizationId_encounterId_idx" ON "EncounterTask"("organizationId", "encounterId");

-- CreateIndex
CREATE INDEX "EncounterTask_organizationId_patientId_createdAt_idx" ON "EncounterTask"("organizationId", "patientId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "EncounterTask_organizationId_status_createdAt_idx" ON "EncounterTask"("organizationId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "EncounterTask_organizationId_assignedNurseId_status_idx" ON "EncounterTask"("organizationId", "assignedNurseId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "EncounterTask_organizationId_id_key" ON "EncounterTask"("organizationId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "FrontDeskPayment_paymentLinkToken_key" ON "FrontDeskPayment"("paymentLinkToken");

-- CreateIndex
CREATE INDEX "FrontDeskPayment_organizationId_patientId_createdAt_idx" ON "FrontDeskPayment"("organizationId", "patientId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "FrontDeskPayment_organizationId_appointmentId_idx" ON "FrontDeskPayment"("organizationId", "appointmentId");

-- CreateIndex
CREATE INDEX "FrontDeskPayment_organizationId_superbillId_idx" ON "FrontDeskPayment"("organizationId", "superbillId");

-- CreateIndex
CREATE INDEX "FrontDeskPayment_organizationId_status_createdAt_idx" ON "FrontDeskPayment"("organizationId", "status", "createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "FrontDeskPayment_organizationId_id_key" ON "FrontDeskPayment"("organizationId", "id");

-- CreateIndex
CREATE INDEX "Appointment_organizationId_roomId_startTime_idx" ON "Appointment"("organizationId", "roomId", "startTime");

-- CreateIndex
CREATE UNIQUE INDEX "Appointment_organizationId_patientId_id_key" ON "Appointment"("organizationId", "patientId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Superbill_organizationId_patientId_id_key" ON "Superbill"("organizationId", "patientId", "id");

-- CreateIndex
CREATE INDEX "BillingTransaction_organizationId_frontDeskPaymentId_idx" ON "BillingTransaction"("organizationId", "frontDeskPaymentId");

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_organizationId_locationId_roomId_fkey" FOREIGN KEY ("organizationId", "locationId", "roomId") REFERENCES "ClinicRoom"("organizationId", "locationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BillingTransaction" ADD CONSTRAINT "BillingTransaction_organizationId_frontDeskPaymentId_fkey" FOREIGN KEY ("organizationId", "frontDeskPaymentId") REFERENCES "FrontDeskPayment"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClinicRoom" ADD CONSTRAINT "ClinicRoom_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClinicRoom" ADD CONSTRAINT "ClinicRoom_organizationId_locationId_fkey" FOREIGN KEY ("organizationId", "locationId") REFERENCES "ClinicLocation"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EncounterTask" ADD CONSTRAINT "EncounterTask_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EncounterTask" ADD CONSTRAINT "EncounterTask_organizationId_patientId_fkey" FOREIGN KEY ("organizationId", "patientId") REFERENCES "Patient"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EncounterTask" ADD CONSTRAINT "EncounterTask_organizationId_patientId_encounterId_fkey" FOREIGN KEY ("organizationId", "patientId", "encounterId") REFERENCES "Encounter"("organizationId", "patientId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EncounterTask" ADD CONSTRAINT "EncounterTask_organizationId_orderedByUserId_fkey" FOREIGN KEY ("organizationId", "orderedByUserId") REFERENCES "User"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EncounterTask" ADD CONSTRAINT "EncounterTask_organizationId_assignedNurseId_fkey" FOREIGN KEY ("organizationId", "assignedNurseId") REFERENCES "User"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EncounterTask" ADD CONSTRAINT "EncounterTask_organizationId_completedByUserId_fkey" FOREIGN KEY ("organizationId", "completedByUserId") REFERENCES "User"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FrontDeskPayment" ADD CONSTRAINT "FrontDeskPayment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FrontDeskPayment" ADD CONSTRAINT "FrontDeskPayment_organizationId_patientId_fkey" FOREIGN KEY ("organizationId", "patientId") REFERENCES "Patient"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FrontDeskPayment" ADD CONSTRAINT "FrontDeskPayment_organizationId_patientId_appointmentId_fkey" FOREIGN KEY ("organizationId", "patientId", "appointmentId") REFERENCES "Appointment"("organizationId", "patientId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FrontDeskPayment" ADD CONSTRAINT "FrontDeskPayment_organizationId_patientId_superbillId_fkey" FOREIGN KEY ("organizationId", "patientId", "superbillId") REFERENCES "Superbill"("organizationId", "patientId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FrontDeskPayment" ADD CONSTRAINT "FrontDeskPayment_organizationId_recordedByUserId_fkey" FOREIGN KEY ("organizationId", "recordedByUserId") REFERENCES "User"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ─────────────────────────────────────────────
-- Hand-written rules (not expressible in schema.prisma)
-- ─────────────────────────────────────────────

-- ─── Rooms ───

ALTER TABLE "ClinicRoom"
  ADD CONSTRAINT "ClinicRoom_name_check"
    CHECK ("name" ~ '\S');

CREATE UNIQUE INDEX "ClinicRoom_live_name_key"
  ON "ClinicRoom" ("organizationId", "locationId", lower(btrim("name")))
  WHERE "deletedAt" IS NULL;

-- A room stays at its location, and cannot be turned off or deleted while a
-- visit is using it.
CREATE OR REPLACE FUNCTION "clinic_room_enforce_integrity"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW."organizationId" <> OLD."organizationId" OR NEW."locationId" <> OLD."locationId" THEN
    RAISE EXCEPTION 'ClinicRoom % cannot be moved to another location', OLD."id"
      USING ERRCODE = 'check_violation';
  END IF;

  IF (OLD."isActive" AND NOT NEW."isActive") OR (OLD."deletedAt" IS NULL AND NEW."deletedAt" IS NOT NULL) THEN
    IF EXISTS (
      SELECT 1 FROM "Appointment"
      WHERE "organizationId" = OLD."organizationId"
        AND "roomId" = OLD."id"
        AND "deletedAt" IS NULL
        AND "status" IN ('IN_ROOM', 'READY_FOR_PROVIDER', 'WITH_PROVIDER', 'NEEDS_PROCEDURE', 'PROCEDURE_DONE')
    ) THEN
      RAISE EXCEPTION 'ClinicRoom % is in use by a visit and cannot be turned off or deleted', OLD."id"
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "ClinicRoom_enforce_integrity"
  BEFORE UPDATE ON "ClinicRoom"
  FOR EACH ROW EXECUTE FUNCTION "clinic_room_enforce_integrity"();

-- ─── Appointment status and room ───

-- Same rule as before, with the new in-clinic statuses. The two telehealth
-- pre-visit statuses fall under ELSE: not checked in yet.
ALTER TABLE "Appointment" DROP CONSTRAINT "Appointment_checked_in_check";
ALTER TABLE "Appointment"
  ADD CONSTRAINT "Appointment_checked_in_check"
    CHECK (CASE
      WHEN "status" IN ('CHECKED_IN', 'IN_ROOM', 'READY_FOR_PROVIDER', 'WITH_PROVIDER', 'NEEDS_PROCEDURE', 'PROCEDURE_DONE', 'COMPLETED')
        THEN "checkedInAt" IS NOT NULL
      WHEN "status" = 'CANCELLED' THEN true -- the patient may leave after check-in
      ELSE "checkedInAt" IS NULL
    END);

-- In-clinic visits need a room from IN_ROOM on; telehealth visits never do.
-- A visit is telehealth when its visit type or its location is. Checked only
-- when one of these fields changes, so visits closed before rooms existed stay
-- as they are.
CREATE OR REPLACE FUNCTION "appointment_enforce_flow"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  room_statuses constant "AppointmentStatus"[] := ARRAY['IN_ROOM', 'READY_FOR_PROVIDER', 'WITH_PROVIDER',
    'NEEDS_PROCEDURE', 'PROCEDURE_DONE', 'COMPLETED']::"AppointmentStatus"[];
  old_status "AppointmentStatus";
  old_room uuid;
  is_telehealth boolean;
  room record;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    old_status := OLD."status";
    old_room := OLD."roomId";
    IF (NEW."status", NEW."roomId", NEW."roomNumber", NEW."locationId", NEW."visitType")
       IS NOT DISTINCT FROM
       (OLD."status", OLD."roomId", OLD."roomNumber", OLD."locationId", OLD."visitType") THEN
      RETURN NEW;
    END IF;
  END IF;

  is_telehealth := NEW."visitType" = 'TELEHEALTH' OR EXISTS (
    SELECT 1 FROM "ClinicLocation"
    WHERE "organizationId" = NEW."organizationId" AND "id" = NEW."locationId" AND "type" = 'TELEHEALTH'
  );

  IF NEW."status" IN ('PENDING_ELIGIBILITY', 'AWAITING_PAYMENT') AND NOT is_telehealth THEN
    RAISE EXCEPTION 'Appointment %: only telehealth visits can have the status %', NEW."id", NEW."status"
      USING ERRCODE = 'check_violation';
  END IF;

  IF NEW."roomId" IS NOT NULL THEN
    -- The lock stops the room being turned off at the same moment. A missing
    -- room, or one at another location, is left to the foreign key.
    SELECT "name", "isActive" AND "deletedAt" IS NULL AS usable INTO room
      FROM "ClinicRoom"
      WHERE "organizationId" = NEW."organizationId" AND "id" = NEW."roomId"
      FOR SHARE;
    IF FOUND THEN
      IF NOT room.usable
         AND (NEW."roomId" IS DISTINCT FROM old_room
              OR (NEW."status" = ANY (room_statuses) AND (old_status IS NULL OR old_status <> ALL (room_statuses)))) THEN
        RAISE EXCEPTION 'Appointment %: the room is not active', NEW."id"
          USING ERRCODE = 'check_violation';
      END IF;
      -- The name at the time of the visit: renaming a room changes no visit.
      IF NEW."roomId" IS DISTINCT FROM old_room THEN
        NEW."roomNumber" := room."name";
      ELSE
        NEW."roomNumber" := OLD."roomNumber";
      END IF;
    END IF;
  ELSIF NEW."status" = ANY (room_statuses) AND NOT is_telehealth THEN
    RAISE EXCEPTION 'Appointment % needs a room before it can be %', NEW."id", NEW."status"
      USING ERRCODE = 'check_violation';
  END IF;

  -- An unpaid link blocks confirming a telehealth visit. To waive the payment,
  -- withdraw the link (deletedAt). Undoing a check-in is not a new confirmation.
  IF NEW."status" = 'CONFIRMED' AND is_telehealth
     AND (old_status IS NULL OR old_status NOT IN ('CONFIRMED', 'CHECKED_IN'))
     AND EXISTS (
       SELECT 1 FROM "FrontDeskPayment"
       WHERE "organizationId" = NEW."organizationId" AND "appointmentId" = NEW."id" AND "deletedAt" IS NULL
         AND "paymentMethod" = 'ONLINE_PAYMENT_LINK' AND "status" IN ('PENDING_LINK', 'FAILED'))
     AND NOT EXISTS (
       SELECT 1 FROM "FrontDeskPayment"
       WHERE "organizationId" = NEW."organizationId" AND "appointmentId" = NEW."id" AND "deletedAt" IS NULL
         AND "status" = 'PAID') THEN
    RAISE EXCEPTION 'Appointment % has an unpaid payment link and cannot be confirmed', NEW."id"
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER "Appointment_enforce_flow"
  BEFORE INSERT OR UPDATE ON "Appointment"
  FOR EACH ROW EXECUTE FUNCTION "appointment_enforce_flow"();

-- ─── Tasks ───

ALTER TABLE "EncounterTask"
  ADD CONSTRAINT "EncounterTask_title_check"
    CHECK ("title" ~ '\S'),
  ADD CONSTRAINT "EncounterTask_completed_check"
    CHECK (("status" = 'COMPLETED') = ("completedAt" IS NOT NULL)
       AND ("completedAt" IS NULL) = ("completedByUserId" IS NULL)),
  -- Otherwise deleting an open task would get around the signing rule.
  ADD CONSTRAINT "EncounterTask_deleted_cancelled_check"
    CHECK ("deletedAt" IS NULL OR "status" = 'CANCELLED');

-- Tasks change only while the note is a draft. The trigger function (from the
-- encounters migration) locks the note, so a task cannot slip in during signing.
CREATE TRIGGER "EncounterTask_require_draft"
  BEFORE INSERT OR UPDATE ON "EncounterTask"
  FOR EACH ROW EXECUTE FUNCTION "encounter_child_require_draft"();

CREATE OR REPLACE FUNCTION "encounter_task_enforce_integrity"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF (NEW."id", NEW."patientId", NEW."orderedByUserId", NEW."createdAt")
     IS DISTINCT FROM (OLD."id", OLD."patientId", OLD."orderedByUserId", OLD."createdAt") THEN
    RAISE EXCEPTION 'EncounterTask %: patient and ordering user cannot be changed', OLD."id"
      USING ERRCODE = 'check_violation';
  END IF;

  IF OLD."status" IN ('COMPLETED', 'CANCELLED')
     AND to_jsonb(NEW) - ARRAY['deletedAt', 'updatedAt'] IS DISTINCT FROM to_jsonb(OLD) - ARRAY['deletedAt', 'updatedAt'] THEN
    RAISE EXCEPTION 'EncounterTask % is % and cannot be changed: order it again instead', OLD."id", OLD."status"
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "EncounterTask_enforce_integrity"
  BEFORE UPDATE ON "EncounterTask"
  FOR EACH ROW EXECUTE FUNCTION "encounter_task_enforce_integrity"();

-- Unchanged from the encounters migration, except for the open task check.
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
      IF EXISTS (
        SELECT 1 FROM "EncounterTask" t
        WHERE t."organizationId" = NEW."organizationId"
          AND t."encounterId" = NEW."id"
          AND t."deletedAt" IS NULL
          AND t."status" IN ('PENDING', 'IN_PROGRESS')
      ) THEN
        RAISE EXCEPTION 'Encounter % cannot be signed: it has open clinical tasks', OLD."id"
          USING ERRCODE = 'check_violation';
      END IF;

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

-- ─── Front-desk payments ───

ALTER TABLE "FrontDeskPayment"
  ADD CONSTRAINT "FrontDeskPayment_amountCents_check"
    CHECK ("amountCents" > 0),
  ADD CONSTRAINT "FrontDeskPayment_link_check"
    CHECK (("paymentMethod" = 'ONLINE_PAYMENT_LINK') = ("paymentLinkToken" IS NOT NULL)
       AND ("paymentMethod" = 'ONLINE_PAYMENT_LINK' OR ("status" <> 'PENDING_LINK' AND "paymentLinkExpiresAt" IS NULL))),
  -- Long enough that a link cannot be guessed.
  ADD CONSTRAINT "FrontDeskPayment_paymentLinkToken_check"
    CHECK ("paymentLinkToken" ~ '^[A-Za-z0-9_-]{32,64}$'),
  ADD CONSTRAINT "FrontDeskPayment_telehealth_appointment_check"
    CHECK ("paymentType" <> 'TELEHEALTH_ADVANCE' OR "appointmentId" IS NOT NULL),
  ADD CONSTRAINT "FrontDeskPayment_paidAt_check"
    CHECK (("status" IN ('PAID', 'REFUNDED')) = ("paidAt" IS NOT NULL)),
  ADD CONSTRAINT "FrontDeskPayment_superbill_paid_check"
    CHECK ("superbillId" IS NULL OR "status" = 'PAID'),
  ADD CONSTRAINT "FrontDeskPayment_externalReference_check"
    CHECK ("externalReference" ~ '\S'),
  -- Money received is never hidden.
  ADD CONSTRAINT "FrontDeskPayment_deleted_unpaid_check"
    CHECK ("deletedAt" IS NULL
        OR ("paymentMethod" = 'ONLINE_PAYMENT_LINK' AND "status" IN ('PENDING_LINK', 'FAILED')));

-- A repeated webhook cannot record the same online payment twice. Check
-- numbers can repeat, so other methods are not limited.
CREATE UNIQUE INDEX "FrontDeskPayment_online_reference_key"
  ON "FrontDeskPayment" ("organizationId", "externalReference")
  WHERE "paymentMethod" = 'ONLINE_PAYMENT_LINK';

CREATE OR REPLACE FUNCTION "front_desk_payment_enforce_integrity"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  posted_to uuid;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW."status" = 'REFUNDED' OR NEW."superbillId" IS NOT NULL THEN
      RAISE EXCEPTION 'FrontDeskPayment must be created unrefunded and without a claim'
        USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;

  IF (NEW."id", NEW."organizationId", NEW."patientId", NEW."appointmentId", NEW."paymentType", NEW."paymentMethod",
      NEW."amountCents", NEW."recordedByUserId", NEW."createdAt")
     IS DISTINCT FROM
     (OLD."id", OLD."organizationId", OLD."patientId", OLD."appointmentId", OLD."paymentType", OLD."paymentMethod",
      OLD."amountCents", OLD."recordedByUserId", OLD."createdAt") THEN
    RAISE EXCEPTION 'FrontDeskPayment %: patient, visit, type, method, amount and recorder cannot be changed', OLD."id"
      USING ERRCODE = 'check_violation';
  END IF;

  IF OLD."paidAt" IS NOT NULL AND NEW."paidAt" IS DISTINCT FROM OLD."paidAt" THEN
    RAISE EXCEPTION 'FrontDeskPayment %: paidAt cannot be changed', OLD."id"
      USING ERRCODE = 'check_violation';
  END IF;

  IF NEW."status" <> OLD."status" AND (OLD."status", NEW."status") NOT IN (
       ('PENDING_LINK', 'PAID'), ('PENDING_LINK', 'FAILED'), ('FAILED', 'PAID'), ('PAID', 'REFUNDED')) THEN
    RAISE EXCEPTION 'FrontDeskPayment % cannot go from % to %', OLD."id", OLD."status", NEW."status"
      USING ERRCODE = 'check_violation';
  END IF;

  IF NEW."status" = 'REFUNDED' AND OLD."status" = 'PAID' AND OLD."superbillId" IS NOT NULL THEN
    RAISE EXCEPTION 'FrontDeskPayment % is posted to a claim: reverse it there before refunding it', OLD."id"
      USING ERRCODE = 'check_violation';
  END IF;

  -- superbillId only follows the ledger: the claim where this payment is
  -- posted and not reversed, if any.
  IF NEW."superbillId" IS DISTINCT FROM OLD."superbillId" THEN
    SELECT t."superbillId" INTO posted_to
      FROM "BillingTransaction" t
      WHERE t."organizationId" = OLD."organizationId"
        AND t."frontDeskPaymentId" = OLD."id"
        AND NOT EXISTS (
          SELECT 1 FROM "BillingTransaction" r
          WHERE r."organizationId" = t."organizationId"
            AND r."superbillId" = t."superbillId"
            AND r."reversesTransactionId" = t."id"
        )
      LIMIT 1;
    IF NEW."superbillId" IS DISTINCT FROM posted_to THEN
      RAISE EXCEPTION 'FrontDeskPayment %: superbillId is set only by posting the payment to a claim', OLD."id"
        USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER "FrontDeskPayment_enforce_integrity"
  BEFORE INSERT OR UPDATE ON "FrontDeskPayment"
  FOR EACH ROW EXECUTE FUNCTION "front_desk_payment_enforce_integrity"();

-- ─── Posting a payment to a claim ───

ALTER TABLE "BillingTransaction"
  ADD CONSTRAINT "BillingTransaction_frontDeskPayment_check"
    CHECK ("frontDeskPaymentId" IS NULL
        OR ("source" = 'PATIENT' AND "type" = 'PAYMENT' AND "reversesTransactionId" IS NULL));

-- Unchanged from the billing migration, except for the front-desk payment check.
CREATE OR REPLACE FUNCTION "billing_transaction_before_insert"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  claim record;
  original record;
  payment record;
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

  -- The lock stops one payment being posted to two claims at once. A missing
  -- payment is left to the foreign key, and the claim's patient is checked by
  -- the payment's own foreign key when its superbillId is set.
  IF NEW."frontDeskPaymentId" IS NOT NULL THEN
    SELECT "status", "amountCents", "superbillId" INTO payment
      FROM "FrontDeskPayment"
      WHERE "organizationId" = NEW."organizationId" AND "id" = NEW."frontDeskPaymentId"
      FOR NO KEY UPDATE;
    IF FOUND AND (payment."status" <> 'PAID'
                  OR payment."superbillId" IS NOT NULL
                  OR payment."amountCents" <> NEW."amountCents") THEN
      RAISE EXCEPTION 'FrontDeskPayment % must be paid, not on a claim yet, and posted for its full amount', NEW."frontDeskPaymentId"
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  NEW."createdAt" := clock_timestamp();
  RETURN NEW;
END;
$$;

-- Posting sets the payment's claim; reversing that posting clears it, so the
-- payment can go to a replacement claim.
CREATE OR REPLACE FUNCTION "billing_transaction_link_front_desk_payment"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  payment_id uuid := NEW."frontDeskPaymentId";
BEGIN
  IF NEW."reversesTransactionId" IS NOT NULL THEN
    SELECT "frontDeskPaymentId" INTO payment_id
      FROM "BillingTransaction"
      WHERE "organizationId" = NEW."organizationId" AND "id" = NEW."reversesTransactionId";
  END IF;

  IF payment_id IS NOT NULL THEN
    UPDATE "FrontDeskPayment"
      SET "superbillId" = CASE WHEN NEW."reversesTransactionId" IS NULL THEN NEW."superbillId" END,
          "updatedAt" = NEW."createdAt"
      WHERE "organizationId" = NEW."organizationId" AND "id" = payment_id;
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER "BillingTransaction_link_front_desk_payment"
  AFTER INSERT ON "BillingTransaction"
  FOR EACH ROW EXECUTE FUNCTION "billing_transaction_link_front_desk_payment"();

-- ─── Soft-delete only ───
-- Block hard DELETE and TRUNCATE (function from the patient_registry migration).

CREATE TRIGGER "ClinicRoom_block_delete"
  BEFORE DELETE ON "ClinicRoom" FOR EACH ROW EXECUTE FUNCTION "block_hard_delete"();
CREATE TRIGGER "ClinicRoom_block_truncate"
  BEFORE TRUNCATE ON "ClinicRoom" FOR EACH STATEMENT EXECUTE FUNCTION "block_hard_delete"();

CREATE TRIGGER "EncounterTask_block_delete"
  BEFORE DELETE ON "EncounterTask" FOR EACH ROW EXECUTE FUNCTION "block_hard_delete"();
CREATE TRIGGER "EncounterTask_block_truncate"
  BEFORE TRUNCATE ON "EncounterTask" FOR EACH STATEMENT EXECUTE FUNCTION "block_hard_delete"();

CREATE TRIGGER "FrontDeskPayment_block_delete"
  BEFORE DELETE ON "FrontDeskPayment" FOR EACH ROW EXECUTE FUNCTION "block_hard_delete"();
CREATE TRIGGER "FrontDeskPayment_block_truncate"
  BEFORE TRUNCATE ON "FrontDeskPayment" FOR EACH STATEMENT EXECUTE FUNCTION "block_hard_delete"();

-- ─────────────────────────────────────────────
-- Starter data for clinics that already exist
-- ─────────────────────────────────────────────
-- New clinics and new databases get the same from src/lib/clinic-defaults.ts.
-- An empty database has no clinics, so nothing is added there.

-- Without rooms, no in-clinic visit could go past check-in.
WITH added AS (
  INSERT INTO "ClinicRoom" ("id", "organizationId", "locationId", "name", "roomType", "updatedAt")
  SELECT gen_random_uuid(), l."organizationId", l."id", room."name", room."roomType"::"RoomType", CURRENT_TIMESTAMP
    FROM "ClinicLocation" l
    CROSS JOIN (VALUES ('Exam 1', 'EXAM'), ('Exam 2', 'EXAM'), ('Procedure Room', 'PROCEDURE')) AS room("name", "roomType")
    WHERE l."type" = 'PHYSICAL' AND l."deletedAt" IS NULL
  RETURNING *
)
INSERT INTO "AuditLog" ("id", "organizationId", "actorRole", "action", "resourceType", "resourceId", "userAgent", "changes")
SELECT gen_random_uuid(), "organizationId", 'System', 'CREATE', 'ClinicRoom', "id"::text, 'prisma-migration',
       jsonb_build_object('before', NULL, 'after', jsonb_build_object(
         'locationId', "locationId", 'name', "name", 'roomType', "roomType", 'isActive', "isActive"))
  FROM added;

-- Visits whose typed room matches one of the new rooms.
WITH linked AS (
  UPDATE "Appointment" a
    SET "roomId" = r."id", "updatedAt" = CURRENT_TIMESTAMP
    FROM "ClinicRoom" r
    WHERE r."organizationId" = a."organizationId" AND r."locationId" = a."locationId"
      AND lower(btrim(r."name")) = lower(btrim(a."roomNumber"))
      AND a."deletedAt" IS NULL
    RETURNING a."organizationId", a."id", a."roomId"
)
INSERT INTO "AuditLog" ("id", "organizationId", "actorRole", "action", "resourceType", "resourceId", "userAgent", "changes")
SELECT gen_random_uuid(), "organizationId", 'System', 'UPDATE', 'Appointment', "id"::text, 'prisma-migration',
       jsonb_build_object('before', jsonb_build_object('roomId', NULL), 'after', jsonb_build_object('roomId', "roomId"))
  FROM linked;

-- Four narrower permissions, and the Nurse role.
INSERT INTO "Permission" ("id", "organizationId", "key", "category", "description", "updatedAt")
SELECT gen_random_uuid(), o."id", p."key", p."category", p."description", CURRENT_TIMESTAMP
  FROM "Organization" o
  CROSS JOIN (VALUES
    ('rooming.manage', 'Scheduling', 'Room patients, move visits through the clinic flow and check eligibility'),
    ('clinical.record', 'Clinical', 'Record vitals, allergies and medications'),
    ('tasks.complete', 'Clinical', 'Start and complete clinical tasks'),
    ('payments.collect', 'Billing', 'Take front-desk payments and send payment links')
  ) AS p("key", "category", "description")
  WHERE NOT o."isPlatform"
  ON CONFLICT ("organizationId", "key") DO NOTHING;

WITH added AS (
  INSERT INTO "Role" ("id", "organizationId", "name", "description", "isSystem", "updatedAt")
  SELECT gen_random_uuid(), "id", 'Nurse', 'Nurse or medical assistant: rooming, vitals and clinical tasks', true, CURRENT_TIMESTAMP
    FROM "Organization"
    WHERE NOT "isPlatform"
    ON CONFLICT ("organizationId", "name") DO NOTHING
  RETURNING *
)
INSERT INTO "AuditLog" ("id", "organizationId", "actorRole", "action", "resourceType", "resourceId", "userAgent", "changes")
SELECT gen_random_uuid(), "organizationId", 'System', 'CREATE', 'Role', "id"::text, 'prisma-migration',
       jsonb_build_object('before', NULL, 'after', jsonb_build_object('name', "name", 'isSystem', true))
  FROM added;

WITH added AS (
  INSERT INTO "RolePermission" ("organizationId", "roleId", "permissionId")
  SELECT r."organizationId", r."id", p."id"
    FROM (VALUES
      ('Clinic Admin', 'rooming.manage'), ('Clinic Admin', 'clinical.record'),
      ('Clinic Admin', 'tasks.complete'), ('Clinic Admin', 'payments.collect'),
      ('Provider', 'rooming.manage'), ('Provider', 'clinical.record'), ('Provider', 'tasks.complete'),
      ('Nurse', 'patient.view'), ('Nurse', 'schedule.view'), ('Nurse', 'rooming.manage'),
      ('Nurse', 'clinical.record'), ('Nurse', 'tasks.complete'),
      ('Receptionist', 'rooming.manage'), ('Receptionist', 'payments.collect'),
      ('Biller', 'payments.collect')
    ) AS grants("role", "permission")
    JOIN "Role" r ON r."name" = grants."role" AND r."isSystem"
    JOIN "Permission" p ON p."organizationId" = r."organizationId" AND p."key" = grants."permission"
    ON CONFLICT DO NOTHING
  RETURNING "organizationId", "roleId", "permissionId"
)
INSERT INTO "AuditLog" ("id", "organizationId", "actorRole", "action", "resourceType", "resourceId", "userAgent", "changes")
SELECT gen_random_uuid(), a."organizationId", 'System', 'PERMISSION_CHANGE', 'Role', a."roleId"::text, 'prisma-migration',
       jsonb_build_object('before', jsonb_build_object('added', '[]'::jsonb),
                          'after', jsonb_build_object('role', r."name", 'added', jsonb_agg(p."key" ORDER BY p."key")))
  FROM added a
  JOIN "Role" r ON r."organizationId" = a."organizationId" AND r."id" = a."roleId"
  JOIN "Permission" p ON p."organizationId" = a."organizationId" AND p."id" = a."permissionId"
  GROUP BY a."organizationId", a."roleId", r."name";
