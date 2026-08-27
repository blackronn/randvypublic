-- URUN BARKODU BENZERSIZ (isletme icinde)
--
-- Kamerayla okutma geliyor: ayni isletmede iki urune ayni barkod yazilabiliyor
-- ve by-barcode findFirst rastgele birini donduruyordu. Once bos/bosluklu
-- degerler NULL'a cekilir (Postgres unique NULL'lari esit saymaz), sonra
-- benzersiz indeks konur. Ayni (isletme, barkod) ciftinden birden fazla varsa
-- EN YENISI kalir, digerlerinin barkodu bosaltilir — urunler silinmez.

UPDATE products SET barcode = NULLIF(TRIM(barcode), '') WHERE barcode IS NOT NULL;

UPDATE products p
SET barcode = NULL
WHERE p.barcode IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM products q
    WHERE q.business_id = p.business_id
      AND q.barcode = p.barcode
      AND (q.created_at > p.created_at OR (q.created_at = p.created_at AND q.id > p.id))
  );

DROP INDEX IF EXISTS "products_business_id_barcode_idx";

CREATE UNIQUE INDEX "products_business_id_barcode_key"
  ON "products"("business_id", "barcode");
