CREATE TYPE "CampaignDiscountType" AS ENUM ('PERCENTAGE', 'FIXED_AMOUNT');

CREATE TABLE "campaigns" (
  "id" UUID NOT NULL,
  "business_id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "discount_type" "CampaignDiscountType" NOT NULL,
  "discount_value" DECIMAL(10,2) NOT NULL,
  "applies_to_all_services" BOOLEAN NOT NULL DEFAULT false,
  "start_at" TIMESTAMP(3) NOT NULL,
  "end_at" TIMESTAMP(3) NOT NULL,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "campaigns_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "campaign_services" (
  "id" UUID NOT NULL,
  "campaign_id" UUID NOT NULL,
  "service_id" UUID NOT NULL,
  CONSTRAINT "campaign_services_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "campaigns_business_id_is_active_start_at_end_at_idx"
ON "campaigns"("business_id", "is_active", "start_at", "end_at");

CREATE UNIQUE INDEX "campaign_services_campaign_id_service_id_key"
ON "campaign_services"("campaign_id", "service_id");

CREATE INDEX "campaign_services_service_id_idx"
ON "campaign_services"("service_id");

ALTER TABLE "campaigns"
ADD CONSTRAINT "campaigns_business_id_fkey"
FOREIGN KEY ("business_id") REFERENCES "businesses"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "campaign_services"
ADD CONSTRAINT "campaign_services_campaign_id_fkey"
FOREIGN KEY ("campaign_id") REFERENCES "campaigns"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "campaign_services"
ADD CONSTRAINT "campaign_services_service_id_fkey"
FOREIGN KEY ("service_id") REFERENCES "services"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
