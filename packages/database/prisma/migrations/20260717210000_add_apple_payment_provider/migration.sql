DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'PaymentProvider') THEN
    CREATE TYPE "PaymentProvider" AS ENUM ('STRIPE', 'TAMI', 'APPLE');
  ELSE
    ALTER TYPE "PaymentProvider" ADD VALUE IF NOT EXISTS 'APPLE';
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'PaymentAttemptStatus') THEN
    CREATE TYPE "PaymentAttemptStatus" AS ENUM ('PENDING', 'SUCCEEDED', 'FAILED', 'EXPIRED');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "payment_attempts" (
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
  ADD COLUMN IF NOT EXISTS "provider" "PaymentProvider" NOT NULL DEFAULT 'STRIPE',
  ADD COLUMN IF NOT EXISTS "provider_payment_id" TEXT;

UPDATE "payments"
SET "provider" = 'STRIPE',
    "provider_payment_id" = "stripe_payment_id"
WHERE "stripe_payment_id" IS NOT NULL
  AND "provider_payment_id" IS NULL;

WITH ranked_payments AS (
  SELECT
    "id",
    row_number() OVER (
      PARTITION BY "provider", "provider_payment_id"
      ORDER BY "created_at" ASC, "id" ASC
    ) AS rn
  FROM "payments"
  WHERE "provider_payment_id" IS NOT NULL
)
UPDATE "payments"
SET "provider_payment_id" = NULL
WHERE "id" IN (
  SELECT "id" FROM ranked_payments WHERE rn > 1
);

CREATE INDEX IF NOT EXISTS "payment_attempts_business_id_status_idx" ON "payment_attempts"("business_id", "status");
CREATE INDEX IF NOT EXISTS "payment_attempts_expires_at_idx" ON "payment_attempts"("expires_at");
CREATE UNIQUE INDEX IF NOT EXISTS "payment_attempts_provider_external_order_id_key" ON "payment_attempts"("provider", "external_order_id");
CREATE UNIQUE INDEX IF NOT EXISTS "payments_provider_provider_payment_id_key" ON "payments"("provider", "provider_payment_id");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'payment_attempts_business_id_fkey'
  ) THEN
    ALTER TABLE "payment_attempts"
      ADD CONSTRAINT "payment_attempts_business_id_fkey"
      FOREIGN KEY ("business_id") REFERENCES "businesses"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'payment_attempts_user_id_fkey'
  ) THEN
    ALTER TABLE "payment_attempts"
      ADD CONSTRAINT "payment_attempts_user_id_fkey"
      FOREIGN KEY ("user_id") REFERENCES "users"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
