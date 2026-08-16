-- Musteri isminin kaynagi. Tek bir "isletme duzeltti mi" bayragi yerine
-- oncelikli kaynak: CONTACT > MANUAL > WEB. Yalnizca esit veya daha yuksek
-- oncelikli bir kaynak ismi degistirebilir.
CREATE TYPE "CustomerNameSource" AS ENUM ('WEB', 'MANUAL', 'CONTACT');

ALTER TABLE "manual_customers"
ADD COLUMN "name_source" "CustomerNameSource" NOT NULL DEFAULT 'WEB';

-- Onceki bayragi tasi: isletme tarafindan girilmis/duzeltilmis isimler MANUAL.
UPDATE "manual_customers"
SET "name_source" = 'MANUAL'
WHERE "name_edited_by_business" = true;

-- Bayrak name_source ile tamamen karsilandi; iki kaynagi birden tutmak
-- tutarsizlik uretir.
ALTER TABLE "manual_customers"
DROP COLUMN "name_edited_by_business";
