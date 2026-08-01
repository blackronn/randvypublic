-- Admin-only, env-gated live renewal test plan.
ALTER TYPE "SubscriptionPlan" ADD VALUE IF NOT EXISTS 'TEST_DAILY';

-- The plan is deliberately inactive after deploy. It can be priced/activated
-- temporarily from Admin > Subscription Plans and hidden again after testing.
INSERT INTO "subscription_plan_configs" (
  "id", "key", "label", "months", "amount_kurus", "is_active", "sort_order", "created_at", "updated_at"
)
VALUES (
  gen_random_uuid(), 'TEST_DAILY', 'Günlük Test', 0, 100, FALSE, 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
)
ON CONFLICT ("key") DO NOTHING;

-- iyzico Subscription API provider references and payment-failure state.
ALTER TABLE "subscriptions"
ADD COLUMN "iyzico_subscription_reference_code" TEXT,
ADD COLUMN "iyzico_customer_reference_code" TEXT,
ADD COLUMN "iyzico_pricing_plan_reference_code" TEXT,
ADD COLUMN "iyzico_subscription_status" TEXT,
ADD COLUMN "last_payment_failed_at" TIMESTAMP(3),
ADD COLUMN "last_payment_failure_reason" TEXT,
ADD COLUMN "payment_failure_count" INTEGER NOT NULL DEFAULT 0;

CREATE UNIQUE INDEX "subscriptions_iyzico_subscription_reference_code_key"
ON "subscriptions"("iyzico_subscription_reference_code");

-- Webhook delivery log: duplicate delivery is safe, failed processing remains retryable.
CREATE TABLE "iyzico_webhook_events" (
    "id" UUID NOT NULL,
    "iyzi_reference_code" TEXT NOT NULL,
    "event_type" TEXT NOT NULL,
    "subscription_reference_code" TEXT NOT NULL,
    "order_reference_code" TEXT NOT NULL,
    "customer_reference_code" TEXT NOT NULL,
    "event_time" TIMESTAMP(3) NOT NULL,
    "payload" JSONB NOT NULL,
    "processing_attempts" INTEGER NOT NULL DEFAULT 0,
    "processing_error" TEXT,
    "processed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "iyzico_webhook_events_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "iyzico_webhook_events_iyzi_reference_code_key"
ON "iyzico_webhook_events"("iyzi_reference_code");
CREATE INDEX "iyzico_webhook_events_subscription_reference_code_idx"
ON "iyzico_webhook_events"("subscription_reference_code");
CREATE INDEX "iyzico_webhook_events_order_reference_code_idx"
ON "iyzico_webhook_events"("order_reference_code");
CREATE INDEX "iyzico_webhook_events_processed_at_created_at_idx"
ON "iyzico_webhook_events"("processed_at", "created_at");

-- Once a checkout exists, a second live iyzico checkout for the same business
-- would risk two recurring subscriptions. Expire stale rows, retain only the
-- newest pending one, then enforce the rule in PostgreSQL as a race-safe guard.
UPDATE "payment_attempts"
SET "status" = 'EXPIRED'
WHERE "provider" = 'IYZICO'
  AND "status" = 'PENDING'
  AND "expires_at" <= CURRENT_TIMESTAMP;

WITH ranked_pending AS (
  SELECT "id",
         ROW_NUMBER() OVER (
           PARTITION BY "business_id"
           ORDER BY "created_at" DESC, "id" DESC
         ) AS row_number
  FROM "payment_attempts"
  WHERE "provider" = 'IYZICO' AND "status" = 'PENDING'
)
UPDATE "payment_attempts"
SET "status" = 'FAILED'
WHERE "id" IN (
  SELECT "id" FROM ranked_pending WHERE row_number > 1
);

CREATE UNIQUE INDEX "payment_attempts_one_pending_iyzico_per_business"
ON "payment_attempts"("business_id")
WHERE "provider" = 'IYZICO' AND "status" = 'PENDING';
