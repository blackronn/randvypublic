ALTER TYPE "PaymentProvider" ADD VALUE IF NOT EXISTS 'IYZICO';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'SubscriptionSource') THEN
    CREATE TYPE "SubscriptionSource" AS ENUM ('APPLE', 'IYZICO', 'ADMIN_GRANT', 'STRIPE', 'TAMI');
  END IF;
END $$;

ALTER TABLE "subscriptions"
  ADD COLUMN IF NOT EXISTS "source" "SubscriptionSource" NOT NULL DEFAULT 'ADMIN_GRANT';

UPDATE "subscriptions"
SET "source" = 'STRIPE'::"SubscriptionSource"
WHERE "stripe_subscription_id" IS NOT NULL;

UPDATE "subscriptions" AS subscription
SET "source" = COALESCE((
  SELECT CASE payment."provider"::text
    WHEN 'APPLE' THEN 'APPLE'::"SubscriptionSource"
    WHEN 'IYZICO' THEN 'IYZICO'::"SubscriptionSource"
    WHEN 'TAMI' THEN 'TAMI'::"SubscriptionSource"
    WHEN 'STRIPE' THEN 'STRIPE'::"SubscriptionSource"
    ELSE 'ADMIN_GRANT'::"SubscriptionSource"
  END
  FROM "payments" AS payment
  WHERE payment."subscription_id" = subscription."id"
  ORDER BY payment."created_at" DESC
  LIMIT 1
), 'ADMIN_GRANT'::"SubscriptionSource")
WHERE subscription."stripe_subscription_id" IS NULL;

CREATE INDEX IF NOT EXISTS "subscriptions_source_idx" ON "subscriptions"("source");
