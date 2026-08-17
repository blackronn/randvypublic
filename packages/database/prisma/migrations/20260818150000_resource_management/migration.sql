-- FAZ 2 — KAYNAK YONETIMI (oda / kabin / ekipman)
--
-- Personel musait olsa bile kaynak dolu ise randevu verilemez. Hizmet bir veya
-- daha fazla kaynak ADAYI tanimlayabilir; randevu olusurken musait olan ilki
-- tahsis edilir. Hicbir aday tanimlanmamissa hizmet kaynak GEREKTIRMEZ ve
-- bugunku davranis aynen surer.
--
-- VERI TASIMA YOK: mevcut hicbir hizmete kaynak bagli olmadigi icin tum
-- randevu akislari degismeden calisir.

CREATE TYPE "ResourceType" AS ENUM ('ROOM', 'EQUIPMENT', 'OTHER');

CREATE TABLE "resources" (
  "id"          UUID NOT NULL,
  "business_id" UUID NOT NULL,
  "name"        TEXT NOT NULL,
  "type"        "ResourceType" NOT NULL DEFAULT 'ROOM',
  -- Ayni anda kac randevu barindirabilir (iki koltuklu oda icin 2).
  "capacity"    INTEGER NOT NULL DEFAULT 1,
  "notes"       TEXT,
  "sort_order"  INTEGER NOT NULL DEFAULT 0,
  "is_active"   BOOLEAN NOT NULL DEFAULT true,
  "created_at"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at"  TIMESTAMP(3) NOT NULL,
  CONSTRAINT "resources_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "resources_business_id_name_key" ON "resources"("business_id", "name");
CREATE INDEX "resources_business_id_is_active_idx" ON "resources"("business_id", "is_active");

ALTER TABLE "resources" ADD CONSTRAINT "resources_business_id_fkey"
  FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Kapasite anlamli olmali; 0 veya negatif kapasite kaynagi sessizce
-- kullanilamaz hale getirirdi.
ALTER TABLE "resources" ADD CONSTRAINT "resources_capacity_check" CHECK ("capacity" >= 1);

CREATE TABLE "resource_blackouts" (
  "id"          UUID NOT NULL,
  "resource_id" UUID NOT NULL,
  "starts_at"   TIMESTAMPTZ(3) NOT NULL,
  "ends_at"     TIMESTAMPTZ(3) NOT NULL,
  "reason"      TEXT,
  "created_at"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "resource_blackouts_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "resource_blackouts_resource_id_starts_at_ends_at_idx"
  ON "resource_blackouts"("resource_id", "starts_at", "ends_at");

ALTER TABLE "resource_blackouts" ADD CONSTRAINT "resource_blackouts_resource_id_fkey"
  FOREIGN KEY ("resource_id") REFERENCES "resources"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "resource_blackouts" ADD CONSTRAINT "resource_blackouts_range_check"
  CHECK ("ends_at" > "starts_at");

CREATE TABLE "service_resource_requirements" (
  "service_id"  UUID NOT NULL,
  "resource_id" UUID NOT NULL,
  CONSTRAINT "service_resource_requirements_pkey" PRIMARY KEY ("service_id", "resource_id")
);

CREATE INDEX "service_resource_requirements_resource_id_idx"
  ON "service_resource_requirements"("resource_id");

ALTER TABLE "service_resource_requirements" ADD CONSTRAINT "service_resource_requirements_service_id_fkey"
  FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "service_resource_requirements" ADD CONSTRAINT "service_resource_requirements_resource_id_fkey"
  FOREIGN KEY ("resource_id") REFERENCES "resources"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "appointment_resources" (
  "id"             UUID NOT NULL,
  "appointment_id" UUID NOT NULL,
  "resource_id"    UUID NOT NULL,
  -- Randevudan KOPYALANIR: cakisma sorgusu tek tablodan calissin.
  "start_time"     TIMESTAMP(3) NOT NULL,
  "end_time"       TIMESTAMP(3) NOT NULL,
  "created_at"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "appointment_resources_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "appointment_resources_appointment_id_resource_id_key"
  ON "appointment_resources"("appointment_id", "resource_id");
CREATE INDEX "appointment_resources_resource_id_start_time_end_time_idx"
  ON "appointment_resources"("resource_id", "start_time", "end_time");

ALTER TABLE "appointment_resources" ADD CONSTRAINT "appointment_resources_appointment_id_fkey"
  FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- RESTRICT: uzerinde tahsis olan kaynak silinemez; aksi halde gecmis randevunun
-- hangi odada verildigi kaybolurdu. Kaynak is_active = false ile gizlenir.
ALTER TABLE "appointment_resources" ADD CONSTRAINT "appointment_resources_resource_id_fkey"
  FOREIGN KEY ("resource_id") REFERENCES "resources"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
