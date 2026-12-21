-- New values only. PostgreSQL cannot use a new enum value in the transaction
-- that adds it, so the rules that need them are in the next migration.
ALTER TYPE "AppointmentStatus" ADD VALUE 'PENDING_ELIGIBILITY' BEFORE 'SCHEDULED';
ALTER TYPE "AppointmentStatus" ADD VALUE 'AWAITING_PAYMENT' BEFORE 'SCHEDULED';
ALTER TYPE "AppointmentStatus" ADD VALUE 'READY_FOR_PROVIDER' BEFORE 'WITH_PROVIDER';
ALTER TYPE "AppointmentStatus" ADD VALUE 'NEEDS_PROCEDURE' BEFORE 'COMPLETED';
ALTER TYPE "AppointmentStatus" ADD VALUE 'PROCEDURE_DONE' BEFORE 'COMPLETED';
