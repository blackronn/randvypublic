-- FAZ 3 — BEKLEME LISTESI
--
-- Musteri istedigi saatte yer bulamayinca listeye girer; bir randevu iptal
-- edilince veya ertelenince bosalan slot icin siradaki kisiye teklif gider.
--
-- VERI TASIMA YOK: yeni tablolar, mevcut akislara dokunulmuyor.

CREATE TYPE "WaitlistStatus"      AS ENUM ('WAITING', 'OFFERED', 'FULFILLED', 'CANCELLED', 'EXPIRED');
CREATE TYPE "WaitlistOfferStatus" AS ENUM ('OFFERED', 'ACCEPTED', 'DECLINED', 'EXPIRED');

CREATE TABLE "waitlist_entries" (
  "id"                 UUID NOT NULL,
  "business_id"        UUID NOT NULL,
  "service_id"         UUID NOT NULL,
  "staff_id"           UUID,
  "customer_id"        UUID,
  "manual_customer_id" UUID,
  "guest_name"         TEXT,
  "guest_phone"        TEXT,
  "from_date"          TIMESTAMPTZ(3) NOT NULL,
  "to_date"            TIMESTAMPTZ(3) NOT NULL,
  "earliest_time"      TEXT,
  "latest_time"        TEXT,
  "status"             "WaitlistStatus" NOT NULL DEFAULT 'WAITING',
  "priority"           INTEGER NOT NULL DEFAULT 0,
  "note"               TEXT,
  "created_at"         TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at"         TIMESTAMP(3) NOT NULL,
  CONSTRAINT "waitlist_entries_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "waitlist_entries_business_id_status_from_date_idx"
  ON "waitlist_entries"("business_id", "status", "from_date");
CREATE INDEX "waitlist_entries_service_id_idx" ON "waitlist_entries"("service_id");

ALTER TABLE "waitlist_entries" ADD CONSTRAINT "waitlist_entries_business_id_fkey"
  FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "waitlist_entries" ADD CONSTRAINT "waitlist_entries_service_id_fkey"
  FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "waitlist_entries" ADD CONSTRAINT "waitlist_entries_staff_id_fkey"
  FOREIGN KEY ("staff_id") REFERENCES "staff"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "waitlist_entries" ADD CONSTRAINT "waitlist_entries_customer_id_fkey"
  FOREIGN KEY ("customer_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "waitlist_entries" ADD CONSTRAINT "waitlist_entries_manual_customer_id_fkey"
  FOREIGN KEY ("manual_customer_id") REFERENCES "manual_customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Tarih araligi anlamli olmali.
ALTER TABLE "waitlist_entries" ADD CONSTRAINT "waitlist_entries_date_range_check"
  CHECK ("to_date" >= "from_date");

-- Kime teklif gonderilecegi belli olmali: kayitli musteri, musteri defteri
-- kaydi veya en azindan bir telefon. Ucu de bossa kayit sessizce ulasilamaz olurdu.
ALTER TABLE "waitlist_entries" ADD CONSTRAINT "waitlist_entries_contact_check"
  CHECK ("customer_id" IS NOT NULL OR "manual_customer_id" IS NOT NULL OR "guest_phone" IS NOT NULL);

CREATE TABLE "waitlist_offers" (
  "id"             UUID NOT NULL,
  "entry_id"       UUID NOT NULL,
  "staff_id"       UUID NOT NULL,
  "start_time"     TIMESTAMP(3) NOT NULL,
  "end_time"       TIMESTAMP(3) NOT NULL,
  "status"         "WaitlistOfferStatus" NOT NULL DEFAULT 'OFFERED',
  "expires_at"     TIMESTAMP(3) NOT NULL,
  "responded_at"   TIMESTAMP(3),
  "appointment_id" UUID,
  "created_at"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "waitlist_offers_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "waitlist_offers_entry_id_idx" ON "waitlist_offers"("entry_id");
CREATE INDEX "waitlist_offers_status_expires_at_idx" ON "waitlist_offers"("status", "expires_at");

ALTER TABLE "waitlist_offers" ADD CONSTRAINT "waitlist_offers_entry_id_fkey"
  FOREIGN KEY ("entry_id") REFERENCES "waitlist_entries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "waitlist_offers" ADD CONSTRAINT "waitlist_offers_range_check"
  CHECK ("end_time" > "start_time");

-- YARIS KOSULU KORUMASI
--
-- Ayni bos slot icin ayni anda birden fazla kisiye teklif gonderilirse ikisi de
-- kabul edebilir ve tek slota iki randevu dusebilir. Uygulama katmani bunu
-- kontrol etse bile es zamanli iki supurge yarisir.
--
-- Kismi benzersiz indeks: bir (personel, saat) icin AYNI ANDA yalnizca bir
-- ACIK teklif olabilir. Ikinci teklif veritabani seviyesinde reddedilir.
CREATE UNIQUE INDEX "waitlist_offers_open_slot_unique"
  ON "waitlist_offers"("staff_id", "start_time")
  WHERE "status" = 'OFFERED';
