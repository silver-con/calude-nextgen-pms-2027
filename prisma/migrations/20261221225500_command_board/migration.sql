-- AlterTable
ALTER TABLE "Appointment" ADD COLUMN     "eligibilityNotes" VARCHAR(500),
ADD COLUMN     "eligibilityPayload" JSONB,
ADD COLUMN     "expectedCopayCents" INTEGER,
ADD COLUMN     "roomedAt" TIMESTAMPTZ(6),
ADD COLUMN     "statusChangedAt" TIMESTAMPTZ(6);

-- ─────────────────────────────────────────────
-- Hand-written rules (not expressible in schema.prisma)
-- ─────────────────────────────────────────────

ALTER TABLE "Appointment"
  ADD CONSTRAINT "Appointment_expectedCopayCents_check"
    CHECK ("expectedCopayCents" BETWEEN 0 AND 1000000),
  ADD CONSTRAINT "Appointment_eligibility_details_check"
    CHECK ("eligibilityStatus" IS NOT NULL OR ("expectedCopayCents" IS NULL AND "eligibilityNotes" IS NULL)),
  ADD CONSTRAINT "Appointment_eligibilityPayload_check"
    CHECK ("eligibilityPayload" IS NULL
       OR ("eligibilityStatus" IS NOT DISTINCT FROM 'VERIFIED' AND jsonb_typeof("eligibilityPayload") = 'object'));

-- Visits already open: check-in is the closest time on record for both clocks.
UPDATE "Appointment"
  SET "statusChangedAt" = "checkedInAt",
      "roomedAt" = CASE WHEN "status" <> 'CHECKED_IN' AND "roomId" IS NOT NULL THEN "checkedInAt" END
  WHERE "checkedInAt" IS NOT NULL AND "deletedAt" IS NULL
    AND "status" IN ('CHECKED_IN', 'IN_ROOM', 'READY_FOR_PROVIDER', 'WITH_PROVIDER', 'NEEDS_PROCEDURE', 'PROCEDURE_DONE');

-- The two clocks behind the wait timers and the room board. Any value the app
-- sends is replaced. Undoing Completed returns to the same stay in the room.
CREATE OR REPLACE FUNCTION "appointment_set_clocks"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  room_statuses constant "AppointmentStatus"[] := ARRAY['IN_ROOM', 'READY_FOR_PROVIDER', 'WITH_PROVIDER',
    'NEEDS_PROCEDURE', 'PROCEDURE_DONE', 'COMPLETED']::"AppointmentStatus"[];
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW."statusChangedAt" := CURRENT_TIMESTAMP;
    NEW."roomedAt" := CASE
      WHEN NEW."roomId" IS NOT NULL AND NEW."status" = ANY (room_statuses) AND NEW."status" <> 'COMPLETED'
        THEN CURRENT_TIMESTAMP END;
    RETURN NEW;
  END IF;

  IF NEW."status" IS DISTINCT FROM OLD."status" THEN
    NEW."statusChangedAt" := CURRENT_TIMESTAMP;
  ELSE
    NEW."statusChangedAt" := OLD."statusChangedAt";
  END IF;

  IF NEW."roomId" IS NULL OR NEW."status" <> ALL (room_statuses) THEN
    NEW."roomedAt" := NULL;
  ELSIF OLD."status" = ANY (room_statuses) AND NEW."roomId" IS NOT DISTINCT FROM OLD."roomId" THEN
    NEW."roomedAt" := OLD."roomedAt";
  ELSE
    NEW."roomedAt" := CURRENT_TIMESTAMP;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "Appointment_set_clocks"
  BEFORE INSERT OR UPDATE ON "Appointment"
  FOR EACH ROW EXECUTE FUNCTION "appointment_set_clocks"();

-- ─────────────────────────────────────────────
-- A narrow permission for clinics that already exist
-- ─────────────────────────────────────────────
-- New clinics and new databases get the same from src/lib/clinic-defaults.ts.
INSERT INTO "Permission" ("id", "organizationId", "key", "category", "description", "updatedAt")
SELECT gen_random_uuid(), "id", 'summary.print', 'Clinical',
       'Print the After-Visit Summary at checkout, without opening SOAP notes', CURRENT_TIMESTAMP
  FROM "Organization"
  WHERE NOT "isPlatform"
  ON CONFLICT ("organizationId", "key") DO NOTHING;

WITH added AS (
  INSERT INTO "RolePermission" ("organizationId", "roleId", "permissionId")
  SELECT r."organizationId", r."id", p."id"
    FROM "Role" r
    JOIN "Permission" p ON p."organizationId" = r."organizationId" AND p."key" = 'summary.print'
    WHERE r."isSystem" AND r."name" IN ('Clinic Admin', 'Receptionist')
    ON CONFLICT DO NOTHING
  RETURNING "organizationId", "roleId"
)
INSERT INTO "AuditLog" ("id", "organizationId", "actorRole", "action", "resourceType", "resourceId", "userAgent", "changes")
SELECT gen_random_uuid(), a."organizationId", 'System', 'PERMISSION_CHANGE', 'Role', a."roleId"::text, 'prisma-migration',
       jsonb_build_object('before', jsonb_build_object('added', '[]'::jsonb),
                          'after', jsonb_build_object('role', r."name", 'added', jsonb_build_array('summary.print')))
  FROM added a
  JOIN "Role" r ON r."organizationId" = a."organizationId" AND r."id" = a."roleId";
