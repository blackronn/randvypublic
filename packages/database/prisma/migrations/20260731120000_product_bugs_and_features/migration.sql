-- Email change requests: new login e-mail is not applied until the new address is verified.
CREATE TABLE "email_change_requests" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "user_id" UUID NOT NULL,
  "new_email" TEXT NOT NULL,
  "token_hash" TEXT NOT NULL,
  "attempt_count" INTEGER NOT NULL DEFAULT 0,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "used_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "email_change_requests_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "email_change_requests_user_id_used_at_idx" ON "email_change_requests"("user_id", "used_at");
CREATE INDEX "email_change_requests_new_email_idx" ON "email_change_requests"("new_email");
CREATE INDEX "email_change_requests_expires_at_idx" ON "email_change_requests"("expires_at");

ALTER TABLE "email_change_requests"
  ADD CONSTRAINT "email_change_requests_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Separate portfolio images from regular business gallery images.
CREATE TABLE "business_portfolio_images" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "business_id" UUID NOT NULL,
  "staff_id" UUID,
  "service_id" UUID,
  "url" TEXT NOT NULL,
  "caption" TEXT,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "business_portfolio_images_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "business_portfolio_images_business_id_sort_order_idx" ON "business_portfolio_images"("business_id", "sort_order");
CREATE INDEX "business_portfolio_images_staff_id_idx" ON "business_portfolio_images"("staff_id");
CREATE INDEX "business_portfolio_images_service_id_idx" ON "business_portfolio_images"("service_id");

ALTER TABLE "business_portfolio_images"
  ADD CONSTRAINT "business_portfolio_images_business_id_fkey"
  FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "business_portfolio_images"
  ADD CONSTRAINT "business_portfolio_images_staff_id_fkey"
  FOREIGN KEY ("staff_id") REFERENCES "staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "business_portfolio_images"
  ADD CONSTRAINT "business_portfolio_images_service_id_fkey"
  FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Normalized service snapshots per appointment. Appointment.service_id remains as the primary
-- service for old app versions and backwards-compatible screens.
CREATE TABLE "appointment_services" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "appointment_id" UUID NOT NULL,
  "service_id" UUID NOT NULL,
  "staff_id" UUID NOT NULL,
  "sort_order" INTEGER NOT NULL,
  "duration_minutes_snapshot" INTEGER NOT NULL,
  "price_snapshot" DECIMAL(10,2) NOT NULL,
  "max_price_snapshot" DECIMAL(10,2),
  "currency" TEXT NOT NULL DEFAULT 'TRY',
  "start_time" TIMESTAMP(3) NOT NULL,
  "end_time" TIMESTAMP(3) NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "appointment_services_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "appointment_services_appointment_id_sort_order_key" ON "appointment_services"("appointment_id", "sort_order");
CREATE UNIQUE INDEX "appointment_services_appointment_id_service_id_key" ON "appointment_services"("appointment_id", "service_id");
CREATE INDEX "appointment_services_service_id_idx" ON "appointment_services"("service_id");
CREATE INDEX "appointment_services_staff_id_idx" ON "appointment_services"("staff_id");

ALTER TABLE "appointment_services"
  ADD CONSTRAINT "appointment_services_appointment_id_fkey"
  FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "appointment_services"
  ADD CONSTRAINT "appointment_services_service_id_fkey"
  FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "appointment_services"
  ADD CONSTRAINT "appointment_services_staff_id_fkey"
  FOREIGN KEY ("staff_id") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

INSERT INTO "appointment_services" (
  "appointment_id",
  "service_id",
  "staff_id",
  "sort_order",
  "duration_minutes_snapshot",
  "price_snapshot",
  "max_price_snapshot",
  "currency",
  "start_time",
  "end_time",
  "created_at"
)
SELECT
  a."id",
  a."service_id",
  a."staff_id",
  0,
  s."duration_minutes",
  a."total_price",
  s."max_price",
  a."currency",
  a."start_time",
  a."end_time",
  a."created_at"
FROM "appointments" a
JOIN "services" s ON s."id" = a."service_id"
ON CONFLICT ("appointment_id", "service_id") DO NOTHING;
