-- TEK BEKLEYEN SILME TALEBI (DB GUVENCESI)
--
-- NEDEN: "Isletme basina tek PENDING talep" kurali yalnizca uygulama
-- katmanindaydi (findPending + create, atomik degil). Es zamanli iki POST
-- iki PENDING satir uretebiliyordu. Kismi benzersiz indeks ikinci satiri
-- reddeder; uygulama P2002'yi 409'a cevirir.
--
-- Prisma semasi kismi (WHERE'li) indeksi ifade edemez; sema dosyasindaki
-- model yorumunda belirtildi. VERI TASIMA YOK.

-- CreateIndex
CREATE UNIQUE INDEX "business_deletion_requests_one_pending_idx" ON "business_deletion_requests"("business_id") WHERE "status" = 'PENDING';
