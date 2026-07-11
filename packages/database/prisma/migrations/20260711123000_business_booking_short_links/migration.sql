CREATE TABLE "business_booking_links" (
    "id" UUID NOT NULL,
    "business_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "click_count" INTEGER NOT NULL DEFAULT 0,
    "last_click_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "business_booking_links_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "business_booking_links_business_id_key" ON "business_booking_links"("business_id");
CREATE UNIQUE INDEX "business_booking_links_code_key" ON "business_booking_links"("code");
CREATE INDEX "business_booking_links_code_idx" ON "business_booking_links"("code");

ALTER TABLE "business_booking_links"
ADD CONSTRAINT "business_booking_links_business_id_fkey"
FOREIGN KEY ("business_id") REFERENCES "businesses"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
