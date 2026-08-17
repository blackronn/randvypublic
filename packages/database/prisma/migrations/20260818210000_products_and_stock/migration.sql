-- FAZ 4 — STOK VE URUNLER
--
-- Urun karti, tedarikci, stok hareketi ve hizmet-sarf recetesi. Urun adisyona
-- kalem olarak eklenir ve satista stok otomatik duser; adisyon iptalinde geri
-- gelir.
--
-- APPEND-ONLY TETIKLEYICI KULLANILMADI. Stok muhasebe degil operasyonel
-- veridir: yanlis giris ters kayitla duzeltilir. Degistirilemez ucuncu bir
-- defter, hesap silme akisini (package_ledger_entries yuzunden zaten kirilgan)
-- yeniden kirardi.
--
-- VERI TASIMA YOK.

CREATE TYPE "StockMovementType" AS ENUM (
  'PURCHASE', 'SALE', 'SALE_RETURN', 'ADJUSTMENT', 'WASTE', 'CONSUMPTION'
);

CREATE TABLE "suppliers" (
  "id"          UUID NOT NULL,
  "business_id" UUID NOT NULL,
  "name"        TEXT NOT NULL,
  "phone"       TEXT,
  "email"       TEXT,
  "notes"       TEXT,
  "is_active"   BOOLEAN NOT NULL DEFAULT true,
  "created_at"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at"  TIMESTAMP(3) NOT NULL,
  CONSTRAINT "suppliers_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "suppliers_business_id_name_key" ON "suppliers"("business_id", "name");
CREATE INDEX "suppliers_business_id_is_active_idx" ON "suppliers"("business_id", "is_active");

ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_business_id_fkey"
  FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "products" (
  "id"             UUID NOT NULL,
  "business_id"    UUID NOT NULL,
  "supplier_id"    UUID,
  "name"           TEXT NOT NULL,
  "barcode"        TEXT,
  "unit"           TEXT NOT NULL DEFAULT 'adet',
  -- Para alanlari KURUS.
  "purchase_price" INTEGER NOT NULL DEFAULT 0,
  "sale_price"     INTEGER NOT NULL DEFAULT 0,
  "vat_rate"       INTEGER NOT NULL DEFAULT 20,
  -- Denormalize sayac; dogru kaynak stock_movements toplamidir.
  "stock_quantity" INTEGER NOT NULL DEFAULT 0,
  "critical_level" INTEGER NOT NULL DEFAULT 0,
  "is_consumable"  BOOLEAN NOT NULL DEFAULT false,
  "is_active"      BOOLEAN NOT NULL DEFAULT true,
  "created_at"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at"     TIMESTAMP(3) NOT NULL,
  CONSTRAINT "products_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "products_business_id_name_key" ON "products"("business_id", "name");
CREATE INDEX "products_business_id_is_active_idx" ON "products"("business_id", "is_active");
CREATE INDEX "products_business_id_barcode_idx" ON "products"("business_id", "barcode");

ALTER TABLE "products" ADD CONSTRAINT "products_business_id_fkey"
  FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "products" ADD CONSTRAINT "products_supplier_id_fkey"
  FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Negatif fiyat anlamsiz; sessizce kasayi bozar.
ALTER TABLE "products" ADD CONSTRAINT "products_price_check"
  CHECK ("purchase_price" >= 0 AND "sale_price" >= 0);
ALTER TABLE "products" ADD CONSTRAINT "products_vat_check"
  CHECK ("vat_rate" >= 0 AND "vat_rate" <= 100);

CREATE TABLE "stock_movements" (
  "id"            UUID NOT NULL,
  "business_id"   UUID NOT NULL,
  "product_id"    UUID NOT NULL,
  "type"          "StockMovementType" NOT NULL,
  -- Isaretli miktar: giriste pozitif, cikista negatif.
  "quantity"      INTEGER NOT NULL,
  "unit_cost"     INTEGER,
  "reason"        TEXT,
  "checkout_id"   UUID,
  "created_by_id" UUID,
  "created_at"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "stock_movements_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "stock_movements_business_id_created_at_idx"
  ON "stock_movements"("business_id", "created_at");
CREATE INDEX "stock_movements_product_id_created_at_idx"
  ON "stock_movements"("product_id", "created_at");

ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_business_id_fkey"
  FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_product_id_fkey"
  FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Miktari sifir olan hareket bir sey ifade etmez ve defteri kirletir.
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_quantity_check"
  CHECK ("quantity" <> 0);

CREATE TABLE "service_product_usages" (
  "service_id" UUID NOT NULL,
  "product_id" UUID NOT NULL,
  "quantity"   INTEGER NOT NULL DEFAULT 1,
  CONSTRAINT "service_product_usages_pkey" PRIMARY KEY ("service_id", "product_id")
);

CREATE INDEX "service_product_usages_product_id_idx" ON "service_product_usages"("product_id");

ALTER TABLE "service_product_usages" ADD CONSTRAINT "service_product_usages_service_id_fkey"
  FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "service_product_usages" ADD CONSTRAINT "service_product_usages_product_id_fkey"
  FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "service_product_usages" ADD CONSTRAINT "service_product_usages_quantity_check"
  CHECK ("quantity" >= 1);

-- Faz 0'da acilan checkout_items.product_id artik gercek bir tabloya baglanabilir.
ALTER TABLE "checkout_items" ADD CONSTRAINT "checkout_items_product_id_fkey"
  FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "checkout_items_product_id_idx" ON "checkout_items"("product_id");
