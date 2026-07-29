ALTER TABLE "appointments"
ADD COLUMN "no_show_marked_at" TIMESTAMP(3);

CREATE INDEX "appointments_business_id_status_no_show_marked_at_idx"
ON "appointments"("business_id", "status", "no_show_marked_at");
