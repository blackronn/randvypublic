-- Randevu linkinde personel-once akisi (isletme bazli, varsayilan kapali)
ALTER TABLE "businesses" ADD COLUMN IF NOT EXISTS "staff_first_booking" BOOLEAN NOT NULL DEFAULT false;
