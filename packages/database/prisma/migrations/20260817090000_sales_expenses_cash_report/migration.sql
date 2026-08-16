-- Adisyon & Satislar, borc takibi, masraflar ve kasa raporu icin sema genisletmesi.
-- Bu migration YALNIZCA ekleme yapar; mevcut satirlar silinmez veya sifirlanmaz.

-- 1) Havale odeme yontemi -----------------------------------------------------
ALTER TYPE "CheckoutPaymentMethod" ADD VALUE IF NOT EXISTS 'TRANSFER' BEFORE 'ONLINE';

-- 2) Checkout: misafir adi, iptal (soft delete) ve denetim alanlari -----------
ALTER TABLE "checkouts"
  ADD COLUMN IF NOT EXISTS "guest_name"     TEXT,
  ADD COLUMN IF NOT EXISTS "is_cancelled"   BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "cancelled_at"   TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "cancel_reason"  TEXT,
  ADD COLUMN IF NOT EXISTS "created_by_id"  UUID,
  ADD COLUMN IF NOT EXISTS "updated_by_id"  UUID,
  ADD COLUMN IF NOT EXISTS "updated_at"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

CREATE INDEX IF NOT EXISTS "checkouts_business_id_is_cancelled_checked_out_at_idx"
  ON "checkouts"("business_id", "is_cancelled", "checked_out_at");

-- 3) Adisyon hizmet kalemleri (ad + fiyat snapshot) ---------------------------
CREATE TABLE IF NOT EXISTS "checkout_items" (
  "id"            UUID         NOT NULL,
  "checkout_id"   UUID         NOT NULL,
  "service_id"    UUID,
  "name_snapshot" TEXT         NOT NULL,
  "unit_price"    INTEGER      NOT NULL,
  "quantity"      INTEGER      NOT NULL DEFAULT 1,
  "discount"      INTEGER      NOT NULL DEFAULT 0,
  "total"         INTEGER      NOT NULL,
  "sort_order"    INTEGER      NOT NULL DEFAULT 0,
  "created_at"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "checkout_items_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "checkout_items_checkout_id_idx" ON "checkout_items"("checkout_id");
CREATE INDEX IF NOT EXISTS "checkout_items_service_id_idx"  ON "checkout_items"("service_id");

ALTER TABLE "checkout_items"
  ADD CONSTRAINT "checkout_items_checkout_id_fkey"
  FOREIGN KEY ("checkout_id") REFERENCES "checkouts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "checkout_items"
  ADD CONSTRAINT "checkout_items_service_id_fkey"
  FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 4) Tahsilatlar --------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "checkout_payments" (
  "id"                 UUID                    NOT NULL,
  "business_id"        UUID                    NOT NULL,
  "checkout_id"        UUID,
  "customer_id"        UUID,
  "manual_customer_id" UUID,
  "amount"             INTEGER                 NOT NULL,
  "method"             "CheckoutPaymentMethod" NOT NULL,
  "paid_at"            TIMESTAMP(3)            NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "note"               TEXT,
  "is_cancelled"       BOOLEAN                 NOT NULL DEFAULT false,
  "created_by_id"      UUID,
  "created_at"         TIMESTAMP(3)            NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at"         TIMESTAMP(3)            NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "checkout_payments_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "checkout_payments_business_id_is_cancelled_paid_at_idx"
  ON "checkout_payments"("business_id", "is_cancelled", "paid_at");
CREATE INDEX IF NOT EXISTS "checkout_payments_checkout_id_idx"        ON "checkout_payments"("checkout_id");
CREATE INDEX IF NOT EXISTS "checkout_payments_manual_customer_id_idx" ON "checkout_payments"("manual_customer_id");
CREATE INDEX IF NOT EXISTS "checkout_payments_customer_id_idx"        ON "checkout_payments"("customer_id");

ALTER TABLE "checkout_payments"
  ADD CONSTRAINT "checkout_payments_business_id_fkey"
  FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "checkout_payments"
  ADD CONSTRAINT "checkout_payments_checkout_id_fkey"
  FOREIGN KEY ("checkout_id") REFERENCES "checkouts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "checkout_payments"
  ADD CONSTRAINT "checkout_payments_customer_id_fkey"
  FOREIGN KEY ("customer_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "checkout_payments"
  ADD CONSTRAINT "checkout_payments_manual_customer_id_fkey"
  FOREIGN KEY ("manual_customer_id") REFERENCES "manual_customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 5) Masraf kategorileri ------------------------------------------------------
CREATE TABLE IF NOT EXISTS "expense_categories" (
  "id"          UUID         NOT NULL,
  "business_id" UUID,
  "name"        TEXT         NOT NULL,
  "sort_order"  INTEGER      NOT NULL DEFAULT 0,
  "is_active"   BOOLEAN      NOT NULL DEFAULT true,
  "created_at"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "expense_categories_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "expense_categories_business_id_name_key"
  ON "expense_categories"("business_id", "name");
CREATE INDEX IF NOT EXISTS "expense_categories_business_id_is_active_idx"
  ON "expense_categories"("business_id", "is_active");

ALTER TABLE "expense_categories"
  ADD CONSTRAINT "expense_categories_business_id_fkey"
  FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 6) Masraflar ----------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "expenses" (
  "id"             UUID                    NOT NULL,
  "business_id"    UUID                    NOT NULL,
  "category_id"    UUID,
  "description"    TEXT                    NOT NULL,
  "expense_date"   TIMESTAMP(3)            NOT NULL,
  "amount"         INTEGER                 NOT NULL,
  "payment_method" "CheckoutPaymentMethod" NOT NULL,
  "staff_id"       UUID,
  "notes"          TEXT,
  "receipt_url"    TEXT,
  "is_cancelled"   BOOLEAN                 NOT NULL DEFAULT false,
  "cancelled_at"   TIMESTAMP(3),
  "created_by_id"  UUID,
  "updated_by_id"  UUID,
  "created_at"     TIMESTAMP(3)            NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at"     TIMESTAMP(3)            NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "expenses_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "expenses_business_id_is_cancelled_expense_date_idx"
  ON "expenses"("business_id", "is_cancelled", "expense_date");
CREATE INDEX IF NOT EXISTS "expenses_category_id_idx" ON "expenses"("category_id");
CREATE INDEX IF NOT EXISTS "expenses_staff_id_idx"    ON "expenses"("staff_id");

ALTER TABLE "expenses"
  ADD CONSTRAINT "expenses_business_id_fkey"
  FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "expenses"
  ADD CONSTRAINT "expenses_category_id_fkey"
  FOREIGN KEY ("category_id") REFERENCES "expense_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "expenses"
  ADD CONSTRAINT "expenses_staff_id_fkey"
  FOREIGN KEY ("staff_id") REFERENCES "staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 7) Varsayilan masraf kategorileri (business_id NULL = tum isletmelere acik) --
INSERT INTO "expense_categories" ("id", "business_id", "name", "sort_order")
SELECT gen_random_uuid(), NULL, name, ordinality::int
FROM unnest(ARRAY[
  'Aidat', 'Demirbaş', 'Diğer', 'Doğalgaz', 'Elektrik', 'Firma ödemeleri',
  'İnternet', 'Kargo', 'Kira', 'Malzeme ödemeleri', 'Muhasebe', 'Mutfak',
  'Personel ödemeleri', 'Su', 'Telefon', 'Temizlik'
]) WITH ORDINALITY AS t(name, ordinality)
ON CONFLICT DO NOTHING;

-- 8) Gecmis adisyonlari yeni tahsilat tablosuna tasi -------------------------
-- Kasa raporu gelirleri checkout_payments'tan hesaplaniyor. Migration oncesi
-- adisyonlar tam odenmis kabul edilir (eski modelde kismi odeme yoktu), aksi
-- halde gecmis gelirler raporda sifir gorunurdu.
INSERT INTO "checkout_payments" (
  "id", "business_id", "checkout_id", "customer_id", "manual_customer_id",
  "amount", "method", "paid_at", "note", "created_at", "updated_at"
)
SELECT
  gen_random_uuid(), c."business_id", c."id", c."customer_id", c."manual_customer_id",
  c."total", c."payment_method", c."checked_out_at", 'Geçmiş kayıttan aktarıldı',
  c."created_at", CURRENT_TIMESTAMP
FROM "checkouts" c
WHERE c."total" > 0
  AND NOT EXISTS (
    SELECT 1 FROM "checkout_payments" p WHERE p."checkout_id" = c."id"
  );
