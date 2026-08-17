-- ISLETME SAHIBININ YETKI LISTESINI SIFIRLA
--
-- NEDEN
-- Bir onceki migration (20260821000000_backfill_staff_permissions) mevcut
-- personelin yetkilerini dolduruyordu ve kosulu yalnizca
-- `WHERE permissions = ARRAY[]::TEXT[]` idi — ISLETME SAHIBININ personel
-- kaydini AYIRMIYORDU. Sahibin de bir staff kaydi olabildigi icin onun
-- listesi de kismi doldu.
--
-- O sirada zararsizdi: hasPermission sahibi kosulsuz geciriyordu. Ama artik
-- sahip KENDINI KISITLAYABILIYOR ve kural su:
--     kayitli liste BOS  -> hic kisit yok, her sey acik
--     kayitli liste DOLU -> o liste gecerli
-- Dolayisiyla backfill'in biraktigi kismi liste, sahibi hic istemedigi halde
-- kisitlanmis gosterirdi: kasa raporunu, prim oranlarini ve hizmet
-- duzenlemeyi kaybederdi.
--
-- Bu migration sahibin listesini bosaltir, yani "kisit koymadim" durumuna
-- dondurur. Sahip yetki ekranindan kendi tercihini kaydettigi anda listesi
-- yeniden dolar.
--
-- Onceki migration'a DOKUNULMADI: uygulanmis bir migration'in icerigini
-- degistirmek checksum uyusmazligi uretir.

UPDATE "staff" AS s
SET "permissions" = ARRAY[]::TEXT[]
FROM "businesses" AS b
WHERE s."business_id" = b."id"
  AND s."user_id" = b."owner_id"
  AND s."permissions" <> ARRAY[]::TEXT[];
