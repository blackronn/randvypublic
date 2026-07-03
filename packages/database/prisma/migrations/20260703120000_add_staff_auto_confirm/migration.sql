-- Personel bazlı otomatik randevu onayı.
-- Etkin onay = işletme geneli (businesses.auto_confirm_appointments) VEYA bu personel.
-- IF NOT EXISTS: db push / db execute ile tekrar çalıştırılsa da güvenli (idempotent).
ALTER TABLE "staff"
  ADD COLUMN IF NOT EXISTS "auto_confirm_appointments" BOOLEAN NOT NULL DEFAULT false;
