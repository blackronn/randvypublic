ALTER TABLE "appointments" ADD COLUMN "manual_customer_id" UUID;

CREATE INDEX "appointments_manual_customer_id_idx" ON "appointments"("manual_customer_id");

ALTER TABLE "appointments"
ADD CONSTRAINT "appointments_manual_customer_id_fkey"
FOREIGN KEY ("manual_customer_id") REFERENCES "manual_customers"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
