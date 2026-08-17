-- FAZ 1 — BOLUM (Section)
--
-- Hizmet ve kategorilerin ustunde opsiyonel bir organizasyon kati:
-- "Kadin Bolumu", "Erkek Bolumu". Hiyerarsi uc kat: Bolum -> Kategori -> Hizmet.
-- Hizmet kategorisiz olarak dogrudan bolumun altinda da durabilir.
--
-- MUHASEBE SINIRI DEGIL: kasa, abonelik, musteri defteri ve rapor tektir.
--
-- VERI TASIMA YOK. Tum yeni kolonlar nullable; mevcut her isletmenin hizmetleri
-- section_id = NULL kalir, arayuzde "Genel" altinda gorunur ve hicbir davranis
-- degismez. Eski mobil surum bu kolonlari hic gormez, duz liste gostermeye
-- devam eder — zorlamali guncelleme gerekmez.

CREATE TABLE "sections" (
  "id"          UUID NOT NULL,
  "business_id" UUID NOT NULL,
  "name"        TEXT NOT NULL,
  "icon"        TEXT,
  "color"       TEXT,
  "sort_order"  INTEGER NOT NULL DEFAULT 0,
  "is_active"   BOOLEAN NOT NULL DEFAULT true,
  "created_at"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at"  TIMESTAMP(3) NOT NULL,
  CONSTRAINT "sections_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "sections_business_id_name_key" ON "sections"("business_id", "name");
CREATE INDEX "sections_business_id_sort_order_idx" ON "sections"("business_id", "sort_order");

ALTER TABLE "sections" ADD CONSTRAINT "sections_business_id_fkey"
  FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- NULL = "Genel": her bolumde gecerli.
ALTER TABLE "service_categories" ADD COLUMN "section_id" UUID;
ALTER TABLE "services"           ADD COLUMN "section_id" UUID;
-- NULL = personel tum bolumlerde calisir.
ALTER TABLE "staff"              ADD COLUMN "section_id" UUID;
-- Olusturma aninda damgalanir.
ALTER TABLE "appointments"       ADD COLUMN "section_id" UUID;

-- Bolum silinince kategori/hizmet/personel kaybolmaz, "Genel"e duser.
ALTER TABLE "service_categories" ADD CONSTRAINT "service_categories_section_id_fkey"
  FOREIGN KEY ("section_id") REFERENCES "sections"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "services" ADD CONSTRAINT "services_section_id_fkey"
  FOREIGN KEY ("section_id") REFERENCES "sections"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "staff" ADD CONSTRAINT "staff_section_id_fkey"
  FOREIGN KEY ("section_id") REFERENCES "sections"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- RESTRICT: damganin amaci gecmisi korumak. SET NULL olsaydi bolum silindiginde
-- damga da silinir ve gecmis raporun bolum kirilimi kaybolurdu. Bu yuzden
-- gecmisi olan bolum kalici silinemez; is_active = false ile gizlenir.
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_section_id_fkey"
  FOREIGN KEY ("section_id") REFERENCES "sections"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "service_categories_business_id_section_id_idx"
  ON "service_categories"("business_id", "section_id");
CREATE INDEX "services_business_id_section_id_sort_order_idx"
  ON "services"("business_id", "section_id", "sort_order");
CREATE INDEX "staff_business_id_section_id_idx"
  ON "staff"("business_id", "section_id");
CREATE INDEX "appointments_business_id_section_id_start_time_idx"
  ON "appointments"("business_id", "section_id", "start_time");
