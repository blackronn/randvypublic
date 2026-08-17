-- FAZ 8 — PERSONEL YETKILERI
--
-- Yetki modeli iki kademeliydi: isletme sahibi her seyi gorur, personel
-- yalnizca kendi kaydini. Arada kalan gercek ihtiyaclar vardi —
-- "resepsiyonist takvimi ve tahsilati gorsun ama kasa raporunu gormesin".
--
-- BOS DIZI = BUGUNKU DAVRANIS. Mevcut hicbir personelin yetkisi degismiyor;
-- izin verilmedikce hicbir yeni kapi acilmiyor. Isletme sahibi bu listeden
-- BAGIMSIZ olarak her seye erisir.
--
-- Katalog kodda tek yerde: apps/api/src/lib/staff-permissions.ts
--
-- VERI TASIMA YOK.

ALTER TABLE "staff" ADD COLUMN "permissions" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
