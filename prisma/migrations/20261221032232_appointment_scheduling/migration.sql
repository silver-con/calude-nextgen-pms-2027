-- CreateEnum
CREATE TYPE "AppointmentStatus" AS ENUM ('SCHEDULED', 'CONFIRMED', 'CHECKED_IN', 'IN_ROOM', 'WITH_PROVIDER', 'COMPLETED', 'NO_SHOW', 'CANCELLED');

-- CreateTable
CREATE TABLE "Appointment" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "locationId" UUID NOT NULL,
    "providerId" UUID NOT NULL,
    "startTime" TIMESTAMPTZ(6) NOT NULL,
    "endTime" TIMESTAMPTZ(6) NOT NULL,
    "durationMinutes" SMALLINT NOT NULL,
    "visitType" "VisitType" NOT NULL,
    "reasonForVisit" VARCHAR(500) NOT NULL,
    "roomNumber" VARCHAR(50),
    "status" "AppointmentStatus" NOT NULL DEFAULT 'SCHEDULED',
    "checkedInAt" TIMESTAMPTZ(6),
    "cancellationReason" VARCHAR(500),
    "encounterId" UUID,
    "createdByUserId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "Appointment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProviderScheduleRule" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "providerId" UUID NOT NULL,
    "locationId" UUID NOT NULL,
    "dayOfWeek" SMALLINT NOT NULL,
    "startTimeLocal" VARCHAR(5) NOT NULL,
    "endTimeLocal" VARCHAR(5) NOT NULL,
    "slotDurationMinutes" SMALLINT NOT NULL DEFAULT 20,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "ProviderScheduleRule_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Appointment_encounterId_key" ON "Appointment"("encounterId");

-- CreateIndex
CREATE INDEX "Appointment_organizationId_locationId_startTime_idx" ON "Appointment"("organizationId", "locationId", "startTime");

-- CreateIndex
CREATE INDEX "Appointment_organizationId_providerId_startTime_idx" ON "Appointment"("organizationId", "providerId", "startTime");

-- CreateIndex
CREATE INDEX "Appointment_organizationId_patientId_startTime_idx" ON "Appointment"("organizationId", "patientId", "startTime" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "Appointment_organizationId_id_key" ON "Appointment"("organizationId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Appointment_organizationId_patientId_encounterId_key" ON "Appointment"("organizationId", "patientId", "encounterId");

-- CreateIndex
CREATE INDEX "ProviderScheduleRule_organizationId_providerId_dayOfWeek_idx" ON "ProviderScheduleRule"("organizationId", "providerId", "dayOfWeek");

-- CreateIndex
CREATE INDEX "ProviderScheduleRule_organizationId_locationId_dayOfWeek_idx" ON "ProviderScheduleRule"("organizationId", "locationId", "dayOfWeek");

-- CreateIndex
CREATE UNIQUE INDEX "ProviderScheduleRule_organizationId_id_key" ON "ProviderScheduleRule"("organizationId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Encounter_organizationId_patientId_id_key" ON "Encounter"("organizationId", "patientId", "id");

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_organizationId_patientId_fkey" FOREIGN KEY ("organizationId", "patientId") REFERENCES "Patient"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_organizationId_locationId_fkey" FOREIGN KEY ("organizationId", "locationId") REFERENCES "ClinicLocation"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_organizationId_providerId_fkey" FOREIGN KEY ("organizationId", "providerId") REFERENCES "User"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_organizationId_createdByUserId_fkey" FOREIGN KEY ("organizationId", "createdByUserId") REFERENCES "User"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_organizationId_patientId_encounterId_fkey" FOREIGN KEY ("organizationId", "patientId", "encounterId") REFERENCES "Encounter"("organizationId", "patientId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProviderScheduleRule" ADD CONSTRAINT "ProviderScheduleRule_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProviderScheduleRule" ADD CONSTRAINT "ProviderScheduleRule_organizationId_providerId_fkey" FOREIGN KEY ("organizationId", "providerId") REFERENCES "User"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProviderScheduleRule" ADD CONSTRAINT "ProviderScheduleRule_organizationId_locationId_fkey" FOREIGN KEY ("organizationId", "locationId") REFERENCES "ClinicLocation"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ─────────────────────────────────────────────
-- Hand-written rules (not expressible in schema.prisma)
-- ─────────────────────────────────────────────

-- Lets the exclusion constraints below compare UUIDs and integers with "=".
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- Appointment
ALTER TABLE "Appointment"
  ADD CONSTRAINT "Appointment_duration_check"
    CHECK ("durationMinutes" BETWEEN 5 AND 480),
  -- With the check above, this also guarantees endTime > startTime.
  ADD CONSTRAINT "Appointment_time_range_check"
    CHECK (EXTRACT(EPOCH FROM ("endTime" - "startTime")) = "durationMinutes" * 60),
  ADD CONSTRAINT "Appointment_reasonForVisit_check"
    CHECK ("reasonForVisit" ~ '\S'),
  ADD CONSTRAINT "Appointment_checked_in_check"
    CHECK (CASE
      WHEN "status" IN ('CHECKED_IN', 'IN_ROOM', 'WITH_PROVIDER', 'COMPLETED') THEN "checkedInAt" IS NOT NULL
      WHEN "status" = 'CANCELLED' THEN true -- the patient may leave after check-in
      ELSE "checkedInAt" IS NULL
    END),
  ADD CONSTRAINT "Appointment_cancellationReason_check"
    CHECK ("cancellationReason" IS NULL OR "status" = 'CANCELLED'),
  ADD CONSTRAINT "Appointment_encounter_check"
    CHECK ("encounterId" IS NULL OR ("checkedInAt" IS NOT NULL AND "deletedAt" IS NULL)),
  -- No double-booking, even when two people book at the same moment. '[)'
  -- lets one visit start exactly when another ends. Cancelled, no-show and
  -- deleted appointments free their time.
  ADD CONSTRAINT "Appointment_provider_no_overlap"
    EXCLUDE USING gist (
      "organizationId" WITH =,
      "providerId" WITH =,
      tstzrange("startTime", "endTime", '[)') WITH &&
    ) WHERE ("deletedAt" IS NULL AND "status" NOT IN ('CANCELLED', 'NO_SHOW')),
  ADD CONSTRAINT "Appointment_patient_no_overlap"
    EXCLUDE USING gist (
      "organizationId" WITH =,
      "patientId" WITH =,
      tstzrange("startTime", "endTime", '[)') WITH &&
    ) WHERE ("deletedAt" IS NULL AND "status" NOT IN ('CANCELLED', 'NO_SHOW'));

-- An appointment never moves to another patient or organization.
CREATE OR REPLACE FUNCTION "appointment_block_patient_change"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW."organizationId" <> OLD."organizationId" OR NEW."patientId" <> OLD."patientId" THEN
    RAISE EXCEPTION 'Appointment % cannot be moved to another patient or organization', OLD."id"
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "Appointment_block_patient_change"
  BEFORE UPDATE ON "Appointment"
  FOR EACH ROW EXECUTE FUNCTION "appointment_block_patient_change"();

-- ProviderScheduleRule. Zero-padded "HH:MM" text sorts in time order.
ALTER TABLE "ProviderScheduleRule"
  ADD CONSTRAINT "ProviderScheduleRule_dayOfWeek_check"
    CHECK ("dayOfWeek" BETWEEN 0 AND 6),
  ADD CONSTRAINT "ProviderScheduleRule_times_check"
    CHECK ("startTimeLocal" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
       AND "endTimeLocal" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
       AND "endTimeLocal" > "startTimeLocal"),
  ADD CONSTRAINT "ProviderScheduleRule_slotDurationMinutes_check"
    CHECK ("slotDurationMinutes" BETWEEN 5 AND 240),
  -- One provider cannot have overlapping active hours on a day, at any
  -- location. Times are compared as minutes after midnight.
  ADD CONSTRAINT "ProviderScheduleRule_no_overlap"
    EXCLUDE USING gist (
      "organizationId" WITH =,
      "providerId" WITH =,
      "dayOfWeek" WITH =,
      int4range(
        split_part("startTimeLocal", ':', 1)::int * 60 + split_part("startTimeLocal", ':', 2)::int,
        split_part("endTimeLocal", ':', 1)::int * 60 + split_part("endTimeLocal", ':', 2)::int
      ) WITH &&
    ) WHERE ("isActive" AND "deletedAt" IS NULL);

-- Soft-delete only: block hard DELETE and TRUNCATE (function from the
-- patient_registry migration).
CREATE TRIGGER "Appointment_block_delete"
  BEFORE DELETE ON "Appointment" FOR EACH ROW EXECUTE FUNCTION "block_hard_delete"();
CREATE TRIGGER "Appointment_block_truncate"
  BEFORE TRUNCATE ON "Appointment" FOR EACH STATEMENT EXECUTE FUNCTION "block_hard_delete"();

CREATE TRIGGER "ProviderScheduleRule_block_delete"
  BEFORE DELETE ON "ProviderScheduleRule" FOR EACH ROW EXECUTE FUNCTION "block_hard_delete"();
CREATE TRIGGER "ProviderScheduleRule_block_truncate"
  BEFORE TRUNCATE ON "ProviderScheduleRule" FOR EACH STATEMENT EXECUTE FUNCTION "block_hard_delete"();
