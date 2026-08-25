-- "Fiyat belirtmek istemiyorum" secenegi.
--
-- Musteriye fiyat gostermek istemeyen (veya fiyati cok degisken olan)
-- isletmeler icin: hizmet fiyatsiz kaydedilir, musteri yuzeylerinde fiyat
-- alani tamamen bos kalir ve karma secimde toplam yerine "Fiyat isletmede
-- belirlenecek" gosterilir. price kolonu 0 tutulur; gercek tutar tahsilatta
-- girilir (mevcut adisyon akisi).
ALTER TABLE "services" ADD COLUMN "is_price_hidden" BOOLEAN NOT NULL DEFAULT false;

-- Randevu anindaki damga: hizmetin gizlilik ayari sonradan degisse de
-- gecmis randevunun ozeti tutarli kalir.
ALTER TABLE "appointment_services" ADD COLUMN "price_hidden_snapshot" BOOLEAN NOT NULL DEFAULT false;
