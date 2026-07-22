CREATE TABLE "guest_phone_verifications" (
  "id" UUID NOT NULL,
  "phone" TEXT NOT NULL,
  "verified_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "guest_phone_verifications_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "guest_phone_verifications_phone_key"
ON "guest_phone_verifications"("phone");

CREATE INDEX "guest_phone_verifications_expires_at_idx"
ON "guest_phone_verifications"("expires_at");
