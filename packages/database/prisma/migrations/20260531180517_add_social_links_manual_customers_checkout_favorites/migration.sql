-- CreateEnum
CREATE TYPE "CheckoutPaymentMethod" AS ENUM ('CASH', 'CARD', 'ONLINE', 'OTHER');

-- AlterEnum
ALTER TYPE "AppointmentStatus" ADD VALUE 'CHECKED_OUT';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "PaymentMethod" ADD VALUE 'ONLINE';
ALTER TYPE "PaymentMethod" ADD VALUE 'OTHER';

-- CreateTable
CREATE TABLE "business_social_links" (
    "id" UUID NOT NULL,
    "business_id" UUID NOT NULL,
    "platform" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "business_social_links_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "manual_customers" (
    "id" UUID NOT NULL,
    "business_id" UUID NOT NULL,
    "first_name" TEXT NOT NULL,
    "last_name" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "notes" TEXT,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "linked_user_id" UUID,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "manual_customers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "checkouts" (
    "id" UUID NOT NULL,
    "business_id" UUID NOT NULL,
    "appointment_id" UUID,
    "staff_id" UUID,
    "customer_id" UUID,
    "manual_customer_id" UUID,
    "subtotal" INTEGER NOT NULL,
    "discount" INTEGER NOT NULL DEFAULT 0,
    "tip_amount" INTEGER NOT NULL DEFAULT 0,
    "tip_staff_id" UUID,
    "total" INTEGER NOT NULL,
    "payment_method" "CheckoutPaymentMethod" NOT NULL,
    "notes" TEXT,
    "service_name" TEXT,
    "checked_out_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "checkouts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_favorites" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "business_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_favorites_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "business_social_links_business_id_idx" ON "business_social_links"("business_id");

-- CreateIndex
CREATE UNIQUE INDEX "business_social_links_business_id_platform_key" ON "business_social_links"("business_id", "platform");

-- CreateIndex
CREATE INDEX "manual_customers_business_id_idx" ON "manual_customers"("business_id");

-- CreateIndex
CREATE INDEX "manual_customers_linked_user_id_idx" ON "manual_customers"("linked_user_id");

-- CreateIndex
CREATE INDEX "manual_customers_business_id_phone_idx" ON "manual_customers"("business_id", "phone");

-- CreateIndex
CREATE UNIQUE INDEX "checkouts_appointment_id_key" ON "checkouts"("appointment_id");

-- CreateIndex
CREATE INDEX "checkouts_business_id_idx" ON "checkouts"("business_id");

-- CreateIndex
CREATE INDEX "checkouts_business_id_checked_out_at_idx" ON "checkouts"("business_id", "checked_out_at");

-- CreateIndex
CREATE INDEX "checkouts_staff_id_idx" ON "checkouts"("staff_id");

-- CreateIndex
CREATE INDEX "customer_favorites_user_id_idx" ON "customer_favorites"("user_id");

-- CreateIndex
CREATE INDEX "customer_favorites_business_id_idx" ON "customer_favorites"("business_id");

-- CreateIndex
CREATE UNIQUE INDEX "customer_favorites_user_id_business_id_key" ON "customer_favorites"("user_id", "business_id");

-- AddForeignKey
ALTER TABLE "business_social_links" ADD CONSTRAINT "business_social_links_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "manual_customers" ADD CONSTRAINT "manual_customers_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "manual_customers" ADD CONSTRAINT "manual_customers_linked_user_id_fkey" FOREIGN KEY ("linked_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "checkouts" ADD CONSTRAINT "checkouts_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "checkouts" ADD CONSTRAINT "checkouts_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "checkouts" ADD CONSTRAINT "checkouts_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "checkouts" ADD CONSTRAINT "checkouts_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_favorites" ADD CONSTRAINT "customer_favorites_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_favorites" ADD CONSTRAINT "customer_favorites_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
