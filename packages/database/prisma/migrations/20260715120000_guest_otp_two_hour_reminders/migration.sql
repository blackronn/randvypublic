ALTER TABLE "appointments"
ADD COLUMN "two_hour_reminder_sent_at" TIMESTAMP(3);

CREATE TABLE "guest_appointment_verifications" (
  "id" UUID NOT NULL,
  "phone" TEXT NOT NULL,
  "token" TEXT NOT NULL,
  "payload" JSONB NOT NULL,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "used_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "guest_appointment_verifications_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "guest_appointment_verifications_phone_idx"
ON "guest_appointment_verifications"("phone");

CREATE INDEX "guest_appointment_verifications_expires_at_idx"
ON "guest_appointment_verifications"("expires_at");
