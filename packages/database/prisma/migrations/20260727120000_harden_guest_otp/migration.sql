ALTER TABLE "guest_appointment_verifications"
ADD COLUMN "attempt_count" INTEGER NOT NULL DEFAULT 0;
