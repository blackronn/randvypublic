-- MUSTERININ RANDEVUDA GIRDIGI KUPON KODU
--
-- Randevu aninda para tahsil edilmiyor (kapora/on odeme modulu yok), bu yuzden
-- girilen kod o anda bir indirim UYGULAMAZ. Yalnizca kasaya tasinan bir niyettir:
-- adisyon kesilirken kod yeniden dogrulanir, kullanim hakki orada duser.
--
-- ILISKI DEGIL METIN: kupon sonradan silinse veya pasife alinsa bile musteriye
-- ne soz verildigi kayitta kalmali.
--
-- VERI TASIMA YOK. Alan nullable, mevcut randevular etkilenmez.

ALTER TABLE "appointments" ADD COLUMN "coupon_code" TEXT;
