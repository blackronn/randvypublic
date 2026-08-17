-- FAZ 0 (e) — ADISYON KALEMI GENISLEMESI
--
-- Stok, Kupon ve Prim modullerinin UCU de checkout_items tablosuna kolon
-- ekliyordu ve ikisi CheckoutItemType enum'unu FARKLI deger kumeleriyle
-- tanimliyordu. Ayri ayri uygulansalardi biri sessizce atlanip digeri
-- calisma aninda 22P02 verecekti. O yuzden genisleme tek migration'da,
-- en genis kumeyle ve tek sahiple yapiliyor.
--
-- Bu migration hicbir davranisi degistirmez: tum kolonlar nullable veya
-- varsayilanli, veri tasima yok. Kolonlari kullanan kod sonraki fazlarda gelir.

-- Kalem turu. PACKAGE degeri paket satisinin kalem dokumu icin (Faz 6).
CREATE TYPE "CheckoutItemType" AS ENUM ('SERVICE', 'PRODUCT', 'PACKAGE');

-- Satisin turu. GIFT_CARD bilincli olarak YOK: hediye karti modulu kapsam disi
-- ve PostgreSQL'de enum degeri silinemez. Gerekirse sonradan ADD VALUE ile eklenir.
CREATE TYPE "CheckoutSaleType" AS ENUM ('SERVICE', 'PACKAGE');

ALTER TABLE "checkout_items"
  ADD COLUMN "item_type"          "CheckoutItemType" NOT NULL DEFAULT 'SERVICE',
  ADD COLUMN "product_id"         UUID,
  ADD COLUMN "staff_id"           UUID,
  ADD COLUMN "unit_cost"          INTEGER,
  ADD COLUMN "vat_rate"           INTEGER,
  ADD COLUMN "allocated_discount" INTEGER NOT NULL DEFAULT 0;

-- product_id'nin yabanci anahtari Stok modulu (Faz 4) ile birlikte eklenir;
-- products tablosu henuz yok.
ALTER TABLE "checkout_items"
  ADD CONSTRAINT "checkout_items_staff_id_fkey"
  FOREIGN KEY ("staff_id") REFERENCES "staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "checkout_items_staff_id_idx" ON "checkout_items"("staff_id");

ALTER TABLE "checkouts"
  ADD COLUMN "sale_type" "CheckoutSaleType" NOT NULL DEFAULT 'SERVICE';

-- Gecmis paket satislari hizmet satisi gibi gorunuyor. Prim tahakkuku bu kolonu
-- okuyacagi icin (Faz 6) geriye donuk isaretlenir: customer_packages.checkout_id
-- dolu olan her adisyon bir paket satisidir.
UPDATE "checkouts" SET "sale_type" = 'PACKAGE'
WHERE "id" IN (SELECT DISTINCT "checkout_id" FROM "customer_packages" WHERE "checkout_id" IS NOT NULL);
