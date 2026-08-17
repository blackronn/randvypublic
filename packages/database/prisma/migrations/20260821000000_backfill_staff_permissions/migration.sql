-- MEVCUT PERSONELIN YETKILERINI DOLDUR
--
-- NEDEN ZORUNLU
-- Faz 8'de yalnizca 3 anahtar uygulaniyordu ve bos dizi zararsizdi; o
-- migration'in "BOS DIZI = BUGUNKU DAVRANIS" notu ARTIK GECERSIZ. Yeni
-- katalogda yetkiler her uca uygulaniyor, yani bos dizi "hicbir sey yapamaz"
-- demek. Doldurmadan yayina alinirsa bugun calisan her salonda personel
-- aninda takvimi goremez, adisyon kesemez, musteri ekleyemez hale gelir.
--
-- KURAL: BUGUN YAPABILDIGININ TAM KARSILIGI, BIR FAZLASI DEGIL.
-- Asagidaki liste envanterden cikti; yalnizca bugun `assertBusinessMember`
-- (her personel) veya "kendi kaydi" ile yapilabilen eylemleri iceriyor.
--
-- BILINCLI OLARAK DISARIDA BIRAKILANLAR:
--   cash_report.*        bugun CASH_REPORT_VIEW izni gerektiriyor, kimsede yok
--   expenses.view        bugun EXPENSES_MANAGE izni gerektiriyor, kimsede yok
--   commissions.view.all bugun COMMISSIONS_ALL izni gerektiriyor, kimsede yok
--   *.manage.all, staff.*, settings.*, services.manage, coupons.manage ...
--                        bugun yalnizca isletme sahibinde
-- Bunlari doldurmak MEVCUT DAVRANISI GENISLETIRDI; bu migration yalnizca
-- kaybi onler, yeni kapi acmaz.
--
-- YALNIZCA BOS DIZILERI DOLDURUR. `WHERE permissions = ARRAY[]::TEXT[]`
-- kosulu sart: migration ikinci kez calisirsa sahibin sonradan yaptigi
-- daraltmalari geri acmasin.

UPDATE "staff"
SET "permissions" = ARRAY[
  -- Randevu: kendi takvimi ve kendi randevulari
  'appointments.view.own',
  'appointments.create.own',
  'appointments.manage.own',
  'appointments.transfer',
  -- Bu ikisi bugun HICBIR kontrole tabi degil; kaybolmasin diye veriliyor.
  -- Sahibi isterse yetki ekranindan geri alabilir.
  'appointments.overlap',
  'appointments.backdate',
  -- Bekleme listesi: bugun her personel goruyor ve kayit girebiliyor
  'waitlist.view',
  'waitlist.manage',
  -- Oda/ekipman: bugun her personel goruyor
  'resources.view',
  -- Adisyon
  'checkouts.view.own',
  'checkouts.create',
  'checkouts.credit',
  'checkouts.coupon',
  'checkouts.edit.closed',
  'checkouts.cancel',
  -- Borc ve tahsilat
  'debts.view',
  'debts.collect',
  'debts.create',
  -- Masraf: EKLEME bugun korunmasiz (gorme izne bagli, o yuzden yok)
  'expenses.manage',
  -- Rapor: kendi cirosu
  'reports.view.own',
  'reports.export',
  -- Prim: kendi primi
  'commissions.view.own',
  -- Musteri defteri
  'customers.view',
  'customers.contact.view',
  'customers.manage',
  'customers.import',
  'customers.notes.view',
  'customers.notes.manage',
  'reviews.view',
  -- Paket
  'packages.templates.manage',
  'packages.sell',
  'packages.adjust',
  -- Urun
  'products.view',
  'products.sell',
  -- Kupon: gorme
  'coupons.view',
  -- Hizmet listesi: GET /services/manage eskiden sahibe ozeldi ama panelin
  -- HER satis ekrani (adisyon, paket, kupon, bekleme listesi, kaynak, prim)
  -- hizmet secicisi icin bu ucu cagiriyor. Verilmezse mevcut personelde o
  -- ekranlar bos secicilerle acilirdi.
  'services.view',
  -- Personel: liste ve kendi kaydi
  'staff.view',
  'staff.services.manage',
  'staff.hours.manage',
  -- Isletme bilgisi: gorme
  'settings.view'
]::TEXT[]
WHERE "permissions" = ARRAY[]::TEXT[];
