-- The allergy check made when signing now matches the allergy's name as whole
-- words, so "Sulfa" no longer matches "albuterol sulfate". Only that condition
-- of the function changes; the trigger already calls it.
CREATE OR REPLACE FUNCTION "prescription_enforce_integrity"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  lifecycle text[] := ARRAY['status', 'pharmacyAcceptedAt', 'cancelledAt', 'cancellationReason',
                            'discontinuedAt', 'discontinuationReason', 'updatedAt'];
  medication record;
  allergy text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW."status" <> 'DRAFT' THEN
      RAISE EXCEPTION 'Prescription must be created as DRAFT'
        USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;

  IF (NEW."id", NEW."organizationId", NEW."patientId", NEW."rxNumber", NEW."createdByUserId", NEW."createdAt")
     IS DISTINCT FROM
     (OLD."id", OLD."organizationId", OLD."patientId", OLD."rxNumber", OLD."createdByUserId", OLD."createdAt") THEN
    RAISE EXCEPTION 'Prescription %: patient, Rx number and creator cannot be changed', OLD."rxNumber"
      USING ERRCODE = 'check_violation';
  END IF;

  IF OLD."status" <> 'DRAFT' THEN
    -- Signed: nothing changes except through a status change.
    IF NEW."status" = OLD."status" THEN
      IF to_jsonb(NEW) - 'updatedAt' IS DISTINCT FROM to_jsonb(OLD) - 'updatedAt' THEN
        RAISE EXCEPTION 'Prescription % is signed and cannot be changed', OLD."rxNumber"
          USING ERRCODE = 'insufficient_privilege';
      END IF;
      RETURN NEW;
    END IF;

    IF to_jsonb(NEW) - lifecycle IS DISTINCT FROM to_jsonb(OLD) - lifecycle THEN
      RAISE EXCEPTION 'Prescription % is signed and cannot be changed', OLD."rxNumber"
        USING ERRCODE = 'insufficient_privilege';
    END IF;

    IF NOT (
      (OLD."status" = 'SIGNED_SENT' AND NEW."status" IN ('PHARMACY_ACCEPTED', 'CANCELLED', 'DISCONTINUED'))
      OR (OLD."status" = 'PHARMACY_ACCEPTED' AND NEW."status" IN ('CANCELLED', 'DISCONTINUED'))
    ) THEN
      RAISE EXCEPTION 'Prescription % cannot go from % to %', OLD."rxNumber", OLD."status", NEW."status"
        USING ERRCODE = 'check_violation';
    END IF;

    IF NEW."status" <> 'PHARMACY_ACCEPTED'
       AND NEW."pharmacyAcceptedAt" IS DISTINCT FROM OLD."pharmacyAcceptedAt" THEN
      RAISE EXCEPTION 'Prescription %: the pharmacy acceptance time cannot be changed', OLD."rxNumber"
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW."status" = 'DRAFT' THEN
    RETURN NEW;
  END IF;

  IF NEW."status" <> 'SIGNED_SENT' THEN
    RAISE EXCEPTION 'Prescription % must be signed first', OLD."rxNumber"
      USING ERRCODE = 'check_violation';
  END IF;

  -- Signing. The patient row lock (also taken by the NKDA trigger and the
  -- app's clinical saves) keeps a new allergy from slipping in meanwhile.
  PERFORM 1 FROM "Patient"
    WHERE "organizationId" = NEW."organizationId" AND "id" = NEW."patientId"
    FOR UPDATE;

  -- A missing medication is left to the CHECK and the foreign key.
  SELECT "status", "deletedAt" INTO medication
    FROM "PatientMedication"
    WHERE "organizationId" = NEW."organizationId" AND "patientId" = NEW."patientId"
      AND "id" = NEW."patientMedicationId"
    FOR SHARE;
  IF FOUND AND (medication."status" <> 'ACTIVE' OR medication."deletedAt" IS NOT NULL) THEN
    RAISE EXCEPTION 'Prescription %: the linked medication is not active', OLD."rxNumber"
      USING ERRCODE = 'check_violation';
  END IF;

  -- Matches the allergy's name as whole words, or its RxNorm code.
  -- Drug families (penicillin and amoxicillin) are the app's job.
  IF NEW."allergyOverrideReason" IS NULL OR NEW."allergyOverrideReason" !~ '\S' THEN
    SELECT "substanceName" INTO allergy
      FROM "PatientAllergy"
      WHERE "organizationId" = NEW."organizationId"
        AND "patientId" = NEW."patientId"
        AND "status" = 'ACTIVE'
        AND "deletedAt" IS NULL
        AND ("rxNormCode" = NEW."rxNormCode"
             -- Special characters in the allergy's name are escaped.
             OR lower(concat_ws(' | ', NEW."medicationName", NEW."genericName")) ~
                ('(^|[^[:alnum:]])'
                 || regexp_replace(lower(btrim("substanceName")), '([^[:alnum:][:space:]])', '\\\1', 'g')
                 || '($|[^[:alnum:]])'))
      LIMIT 1;
    IF FOUND THEN
      RAISE EXCEPTION 'Prescription %: the patient has an active allergy to %; an override reason is required',
        OLD."rxNumber", allergy
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;
