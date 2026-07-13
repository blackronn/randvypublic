CREATE TYPE "PaymentProvider" AS ENUM ('STRIPE', 'TAMI');

CREATE TYPE "PaymentAttemptStatus" AS ENUM ('PENDING', 'SUCCEEDED', 'FAILED', 'EXPIRED');

CREATE TABLE "payment_attempts" (
    "id" UUID NOT NULL,
    "business_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "provider" "PaymentProvider" NOT NULL,
    "external_order_id" VARCHAR(36) NOT NULL,
    "plan" "SubscriptionPlan" NOT NULL,
    "amount_kurus" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'TRY',
    "status" "PaymentAttemptStatus" NOT NULL DEFAULT 'PENDING',
    "return_target" TEXT NOT NULL,
    "provider_payload" JSONB,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "verified_at" TIMESTAMP(3),
    "processed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payment_attempts_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "payments"
    ADD COLUMN "provider" "PaymentProvider" NOT NULL DEFAULT 'STRIPE',
    ADD COLUMN "provider_payment_id" TEXT;

UPDATE "payments"
SET "provider" = 'STRIPE',
    "provider_payment_id" = "stripe_payment_id"
WHERE "stripe_payment_id" IS NOT NULL;

CREATE INDEX "payment_attempts_business_id_status_idx" ON "payment_attempts"("business_id", "status");
CREATE INDEX "payment_attempts_expires_at_idx" ON "payment_attempts"("expires_at");
CREATE UNIQUE INDEX "payment_attempts_provider_external_order_id_key" ON "payment_attempts"("provider", "external_order_id");
CREATE UNIQUE INDEX "payments_provider_provider_payment_id_key" ON "payments"("provider", "provider_payment_id");

ALTER TABLE "payment_attempts"
    ADD CONSTRAINT "payment_attempts_business_id_fkey"
    FOREIGN KEY ("business_id") REFERENCES "businesses"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "payment_attempts"
    ADD CONSTRAINT "payment_attempts_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
