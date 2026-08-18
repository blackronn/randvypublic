-- HESABINI SILMIS MUSTERILERIN DEFTER KAYITLARINI GIZLE
--
-- NEDEN
-- Musteri kendi hesabini sildiginde anonymizeUserAccount yalnizca User
-- satirini anonimlestiriyordu; isletmelerin defterindeki bagli ManualCustomer
-- kaydina DOKUNULMUYORDU. Kayit listede kaliyor ve "Silinmis Kullanici"
-- olmus bir kisiyi gosteriyordu: aranamaz, ulasilamaz, randevu alamaz bir
-- satir. Kod duzeltildi (yeni silmelerde kayit pasife aliniyor); bu migration
-- HALIHAZIRDA o halde duran kayitlari temizler.
--
-- OLCUT: adina degil, ILISKIYE bakiyoruz. Anonimlestirme User.isActive'i
-- false yapiyor ve linkedUserId'yi koruyor; yani "bagli oldugu hesap pasif"
-- olan defter kaydi tam olarak bu durumdur. Ada bakmak ("Silinmis") gercekten
-- o soyadli bir musteriyi yanlislikla gizleyebilirdi.
--
-- KAYIT SILINMIYOR, GIZLENIYOR: randevu ve adisyon baglari korunur, muhasebe
-- gecmisi bozulmaz. Baglanti da kesilir (kodun yeni davranisiyla ayni).
--
-- Tekrar calistirilabilir: zaten pasif kayitlar kosula girmez.

UPDATE "manual_customers" AS mc
SET "is_active" = false,
    "linked_user_id" = NULL
FROM "users" AS u
WHERE mc."linked_user_id" = u."id"
  AND u."is_active" = false
  AND mc."is_active" = true;

-- NOT: "isletmesi silinmis" defter kayitlari icin AYRICA temizlik YAPILMIYOR.
-- businesses.is_active=false yalnizca silmede degil, deneme suresi bitince
-- ASKIYA ALMADA da yaziliyor (admin.service endTrial). O isletme abone olup
-- geri dondugunde defteri bos kalirdi. Silinmis isletmenin defteri zaten
-- kimseye gorunmedigi icin oradaki kayitlarin durumu onemsiz; kod tarafi ise
-- artik yeni silmelerde pasife aliyor.
