-- AlterTable
ALTER TABLE "User" ADD COLUMN     "allLocationsAccess" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "ClinicLocationHours" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "locationId" UUID NOT NULL,
    "dayOfWeek" SMALLINT NOT NULL,
    "openTimeLocal" VARCHAR(5),
    "closeTimeLocal" VARCHAR(5),
    "isClosed" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "ClinicLocationHours_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserLocationAccess" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "locationId" UUID NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "deletedAt" TIMESTAMPTZ(6),

    CONSTRAINT "UserLocationAccess_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ClinicLocationHours_organizationId_id_key" ON "ClinicLocationHours"("organizationId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ClinicLocationHours_organizationId_locationId_dayOfWeek_key" ON "ClinicLocationHours"("organizationId", "locationId", "dayOfWeek");

-- CreateIndex
CREATE INDEX "UserLocationAccess_organizationId_locationId_idx" ON "UserLocationAccess"("organizationId", "locationId");

-- CreateIndex
CREATE UNIQUE INDEX "UserLocationAccess_organizationId_id_key" ON "UserLocationAccess"("organizationId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "UserLocationAccess_organizationId_userId_locationId_key" ON "UserLocationAccess"("organizationId", "userId", "locationId");

-- AddForeignKey
ALTER TABLE "ClinicLocationHours" ADD CONSTRAINT "ClinicLocationHours_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClinicLocationHours" ADD CONSTRAINT "ClinicLocationHours_organizationId_locationId_fkey" FOREIGN KEY ("organizationId", "locationId") REFERENCES "ClinicLocation"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserLocationAccess" ADD CONSTRAINT "UserLocationAccess_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserLocationAccess" ADD CONSTRAINT "UserLocationAccess_organizationId_userId_fkey" FOREIGN KEY ("organizationId", "userId") REFERENCES "User"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserLocationAccess" ADD CONSTRAINT "UserLocationAccess_organizationId_locationId_fkey" FOREIGN KEY ("organizationId", "locationId") REFERENCES "ClinicLocation"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ─────────────────────────────────────────────
-- Hand-written rules (not expressible in schema.prisma)
-- ─────────────────────────────────────────────

ALTER TABLE "ClinicLocationHours"
  ADD CONSTRAINT "ClinicLocationHours_dayOfWeek_check"
    CHECK ("dayOfWeek" BETWEEN 0 AND 6),
  -- Zero-padded "HH:MM" text sorts in time order.
  ADD CONSTRAINT "ClinicLocationHours_times_check"
    CHECK (CASE
      WHEN "isClosed" THEN "openTimeLocal" IS NULL AND "closeTimeLocal" IS NULL
      ELSE "openTimeLocal" IS NOT NULL AND "closeTimeLocal" IS NOT NULL
       AND "openTimeLocal" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
       AND "closeTimeLocal" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
       AND "openTimeLocal" < "closeTimeLocal"
    END);

-- Overlapping active hours for one provider are already rejected across all
-- locations by "ProviderScheduleRule_no_overlap" (appointment_scheduling
-- migration), which compares organization, provider, day and time but not the
-- location. Nothing to add here.

-- Active provider hours must fit inside the location's operating hours. A day
-- with no live hours row is not checked. Both triggers lock the location row
-- first, so simultaneous changes to the two tables cannot slip past.
CREATE FUNCTION "provider_schedule_rule_check_location_hours"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE h "ClinicLocationHours"%ROWTYPE;
BEGIN
  IF NOT NEW."isActive" OR NEW."deletedAt" IS NOT NULL THEN RETURN NEW; END IF;
  PERFORM 1 FROM "ClinicLocation"
    WHERE "organizationId" = NEW."organizationId" AND "id" = NEW."locationId" FOR NO KEY UPDATE;
  SELECT * INTO h FROM "ClinicLocationHours"
    WHERE "organizationId" = NEW."organizationId" AND "locationId" = NEW."locationId"
      AND "dayOfWeek" = NEW."dayOfWeek" AND "deletedAt" IS NULL;
  IF FOUND AND (h."isClosed" OR NEW."startTimeLocal" < h."openTimeLocal"
                             OR NEW."endTimeLocal" > h."closeTimeLocal") THEN
    RAISE EXCEPTION 'Provider hours are outside the location''s operating hours'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'ProviderScheduleRule_within_location_hours';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "ProviderScheduleRule_within_location_hours"
  BEFORE INSERT OR UPDATE ON "ProviderScheduleRule"
  FOR EACH ROW EXECUTE FUNCTION "provider_schedule_rule_check_location_hours"();

-- The reverse: hours cannot shrink or close under a scheduled provider.
CREATE FUNCTION "clinic_location_hours_enforce_integrity"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW."organizationId", NEW."locationId", NEW."dayOfWeek")
      IS DISTINCT FROM (OLD."organizationId", OLD."locationId", OLD."dayOfWeek") THEN
    RAISE EXCEPTION 'Operating hours cannot be moved to another organization, location or day'
      USING ERRCODE = 'check_violation';
  END IF;
  IF NEW."deletedAt" IS NOT NULL THEN RETURN NEW; END IF;
  PERFORM 1 FROM "ClinicLocation"
    WHERE "organizationId" = NEW."organizationId" AND "id" = NEW."locationId" FOR NO KEY UPDATE;
  IF EXISTS (
    SELECT 1 FROM "ProviderScheduleRule" r
    WHERE r."organizationId" = NEW."organizationId" AND r."locationId" = NEW."locationId"
      AND r."dayOfWeek" = NEW."dayOfWeek" AND r."isActive" AND r."deletedAt" IS NULL
      AND (NEW."isClosed" OR r."startTimeLocal" < NEW."openTimeLocal"
                          OR r."endTimeLocal" > NEW."closeTimeLocal")) THEN
    RAISE EXCEPTION 'A provider is still scheduled outside these operating hours'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'ClinicLocationHours_covers_provider_rules';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "ClinicLocationHours_enforce_integrity"
  BEFORE INSERT OR UPDATE ON "ClinicLocationHours"
  FOR EACH ROW EXECUTE FUNCTION "clinic_location_hours_enforce_integrity"();

-- A removed assignment cannot stay the default, and each user has at most one.
ALTER TABLE "UserLocationAccess"
  ADD CONSTRAINT "UserLocationAccess_default_live_check"
    CHECK (NOT "isDefault" OR "deletedAt" IS NULL);
CREATE UNIQUE INDEX "UserLocationAccess_one_default_key"
  ON "UserLocationAccess" ("organizationId", "userId")
  WHERE "isDefault" AND "deletedAt" IS NULL;

CREATE FUNCTION "user_location_access_block_move"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW."organizationId", NEW."userId", NEW."locationId")
      IS DISTINCT FROM (OLD."organizationId", OLD."userId", OLD."locationId") THEN
    RAISE EXCEPTION 'A location assignment cannot be moved to another organization, user or location'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "UserLocationAccess_block_move"
  BEFORE UPDATE ON "UserLocationAccess"
  FOR EACH ROW EXECUTE FUNCTION "user_location_access_block_move"();

-- Soft-delete only: block hard DELETE and TRUNCATE (function from the
-- patient_registry migration).
CREATE TRIGGER "ClinicLocationHours_block_delete"
  BEFORE DELETE ON "ClinicLocationHours" FOR EACH ROW EXECUTE FUNCTION "block_hard_delete"();
CREATE TRIGGER "ClinicLocationHours_block_truncate"
  BEFORE TRUNCATE ON "ClinicLocationHours" FOR EACH STATEMENT EXECUTE FUNCTION "block_hard_delete"();
CREATE TRIGGER "UserLocationAccess_block_delete"
  BEFORE DELETE ON "UserLocationAccess" FOR EACH ROW EXECUTE FUNCTION "block_hard_delete"();
CREATE TRIGGER "UserLocationAccess_block_truncate"
  BEFORE TRUNCATE ON "UserLocationAccess" FOR EACH STATEMENT EXECUTE FUNCTION "block_hard_delete"();
