-- Hizmetlerin isletme panelinden surukle-birak ile siralanabilmesi icin sira alani.
ALTER TABLE "services"
ADD COLUMN "sort_order" INTEGER NOT NULL DEFAULT 0;

-- Mevcut kayitlar icin baslangic sirasi: kategori icinde ada gore.
-- Boylece migration oncesi gorunum (name asc) aynen korunur.
WITH ordered AS (
  SELECT
    id,
    ROW_NUMBER() OVER (
      PARTITION BY business_id
      ORDER BY name ASC, created_at ASC
    ) - 1 AS position
  FROM "services"
)
UPDATE "services" AS s
SET "sort_order" = ordered.position
FROM ordered
WHERE s.id = ordered.id;

CREATE INDEX "services_business_id_sort_order_idx"
ON "services"("business_id", "sort_order");
