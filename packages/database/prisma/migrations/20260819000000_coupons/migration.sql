-- FAZ 5 — KUPON (indirim kodu)
--
-- Hediye karti KAPSAM DISI: bu migration yalnizca indirim kodunu ekliyor.
-- CheckoutPaymentMethod'a GIFT_CARD eklenmedi, kart defteri yok.
--
-- Append-only tetikleyici KULLANILMADI: kupon kullanimi iptalde
-- `is_cancelled` ile isaretlenir, satir silinmez. Boylece kullanim limiti
-- gecmise donuk denetlenebilir kalir ama defter dokunulamaz olmaz.
--
-- VERI TASIMA YOK.

CREATE TYPE "CouponDiscountType" AS ENUM ('PERCENTAGE', 'FIXED_AMOUNT');

CREATE TABLE "coupons" (
  "id"                 UUID NOT NULL,
  "business_id"        UUID NOT NULL,
  -- Buyuk harfe normalize edilmis kod; musteri kucuk harf yazsa da tutar.
  "code"               TEXT NOT NULL,
  "description"        TEXT,
  "discount_type"      "CouponDiscountType" NOT NULL DEFAULT 'PERCENTAGE',
  -- Yuzde ise 1-100, sabit tutar ise KURUS.
  "discount_value"     INTEGER NOT NULL,
  "max_discount"       INTEGER,
  "min_subtotal"       INTEGER NOT NULL DEFAULT 0,
  "usage_limit"        INTEGER,
  "per_customer_limit" INTEGER,
  "starts_at"          TIMESTAMPTZ(3),
  "ends_at"            TIMESTAMPTZ(3),
  "first_time_only"    BOOLEAN NOT NULL DEFAULT false,
  "service_ids"        UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
  "category_ids"       UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
  "is_active"          BOOLEAN NOT NULL DEFAULT true,
  "created_at"         TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at"         TIMESTAMP(3) NOT NULL,
  CONSTRAINT "coupons_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "coupons_business_id_code_key" ON "coupons"("business_id", "code");
CREATE INDEX "coupons_business_id_is_active_idx" ON "coupons"("business_id", "is_active");

ALTER TABLE "coupons" ADD CONSTRAINT "coupons_business_id_fkey"
  FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Yuzde indirim 1-100 araliginda olmali; %0 anlamsiz, %150 kasayi eksiye dusurur.
ALTER TABLE "coupons" ADD CONSTRAINT "coupons_discount_value_check"
  CHECK (
    "discount_value" > 0
    AND ("discount_type" <> 'PERCENTAGE' OR "discount_value" <= 100)
  );

ALTER TABLE "coupons" ADD CONSTRAINT "coupons_date_range_check"
  CHECK ("starts_at" IS NULL OR "ends_at" IS NULL OR "ends_at" >= "starts_at");

CREATE TABLE "coupon_redemptions" (
  "id"                 UUID NOT NULL,
  "coupon_id"          UUID NOT NULL,
  "checkout_id"        UUID NOT NULL,
  "customer_id"        UUID,
  "manual_customer_id" UUID,
  -- Uygulanan indirim (kurus). Kupon sonradan degisse de bu satir sabit.
  "discount_amount"    INTEGER NOT NULL,
  "is_cancelled"       BOOLEAN NOT NULL DEFAULT false,
  "created_at"         TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "coupon_redemptions_pkey" PRIMARY KEY ("id")
);

-- Bir adisyona yalnizca BIR kupon uygulanabilir. Kural veritabaninda: iki
-- kupon ust uste binerse indirim toplami adisyonu asabilir ve kasa eksiye duser.
CREATE UNIQUE INDEX "coupon_redemptions_checkout_id_key" ON "coupon_redemptions"("checkout_id");
CREATE INDEX "coupon_redemptions_coupon_id_is_cancelled_idx"
  ON "coupon_redemptions"("coupon_id", "is_cancelled");
CREATE INDEX "coupon_redemptions_customer_id_idx" ON "coupon_redemptions"("customer_id");

ALTER TABLE "coupon_redemptions" ADD CONSTRAINT "coupon_redemptions_coupon_id_fkey"
  FOREIGN KEY ("coupon_id") REFERENCES "coupons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- "Ilk kez gelen musteri" kontrolu ve musteri basina limit, checkouts uzerinde
-- musteri bazli sorgu yapiyor ve bu sorgu KASADA MUSTERI BEKLERKEN calisiyor.
-- Mevcut indeksler yalnizca (business_id, checked_out_at) ve staff_id uzerinde;
-- musteri bazli arama tam tarama yapardi.
CREATE INDEX "checkouts_business_id_customer_id_idx"
  ON "checkouts"("business_id", "customer_id") WHERE "is_cancelled" = false;
CREATE INDEX "checkouts_business_id_manual_customer_id_idx"
  ON "checkouts"("business_id", "manual_customer_id") WHERE "is_cancelled" = false;
