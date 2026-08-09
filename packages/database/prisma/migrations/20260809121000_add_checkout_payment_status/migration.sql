CREATE TYPE "CheckoutPaymentStatus" AS ENUM ('PENDING', 'PAID', 'PARTIALLY_PAID', 'REFUNDED', 'CANCELLED');

ALTER TABLE "checkouts"
  ADD COLUMN "payment_status" "CheckoutPaymentStatus" NOT NULL DEFAULT 'PAID';
