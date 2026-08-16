ALTER TABLE "manual_customers"
ADD COLUMN "name_edited_by_business" BOOLEAN NOT NULL DEFAULT false;

-- Existing records created outside the automatic web/app flows are treated as
-- business-owned names. Automatic records remain eligible for a later verified
-- guest booking to correct the name while keeping the same customer identity.
UPDATE "manual_customers"
SET "name_edited_by_business" = true
WHERE "notes" IS DISTINCT FROM 'Misafir kanalından (web) randevu'
  AND "notes" IS DISTINCT FROM 'Uygulama üzerinden randevu aldı';
