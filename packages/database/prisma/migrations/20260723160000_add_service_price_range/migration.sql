ALTER TABLE "services"
ADD COLUMN "max_price" DECIMAL(10, 2);

ALTER TABLE "services"
ADD CONSTRAINT "services_price_range_check"
CHECK ("max_price" IS NULL OR "max_price" >= "price");
