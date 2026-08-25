import { randomBytes } from 'crypto';
import type { Prisma, PrismaClient } from '@prisma/client';

/** Hem `prisma` hem de bir transaction istemcisi verilebilir. */
type DbClient = PrismaClient | Prisma.TransactionClient;

/** Tek bir adim. Hata mesajinda hangi adimin dustugu gorunsun diye adlandirilir. */
type Step = [label: string, run: () => Promise<unknown>];

/**
 * NEDEN SILME DEGIL ANONIMLESTIRME
 *
 * `package_ledger_entries` tablosunda veritabani seviyesinde bir tetikleyici var
 * (`package_ledger_entries_append_only`): UPDATE ve DELETE reddediliyor. Paket
 * hareketleri bilincli olarak degistirilemez bir muhasebe izi.
 *
 * Bu yuzden "her seyi sil" mumkun degil; silmeye calisildiginda islem
 * P0001 hatasiyla dusuyordu. Onun yerine kisisel veriler temizlenir, kayit
 * yayindan kaldirilir ve e-posta/telefon serbest birakilir. Muhasebe izi bozulmaz,
 * KVKK gereklilikleri karsilanir, kullanici ayni bilgilerle yeniden kayit olabilir.
 */
async function runSteps(steps: Step[]): Promise<void> {
  for (const [label, run] of steps) {
    try {
      await run();
    } catch (error) {
      const message = (error as Error)?.message ?? String(error);
      throw new Error(`[${label}] ${message.split('\n').filter(Boolean).slice(-1)[0] ?? message}`);
    }
  }
}

/** Benzersiz kolonlari serbest birakmak icin cakismayan bir son ek uretir. */
function uniqueSuffix(): string {
  return randomBytes(6).toString('hex');
}

/**
 * Isletmeyi yayindan kaldirir ve kisisel verilerini temizler.
 *
 * Randevular, adisyonlar, tahsilatlar ve paket hareketleri KORUNUR: bunlar
 * muhasebe kayitlari. Silinen tek sey kisisel icerik (gorseller) ve kimlik
 * bilgileri.
 */
export async function anonymizeBusinessRecords(db: DbClient, businessId: string): Promise<void> {
  const suffix = uniqueSuffix();

  await runSteps([
    // Isletme kimligi ve iletisim bilgileri. `slug` benzersiz oldugu icin
    // degistirilir; boylece eski adres yeniden kullanilabilir hale gelir.
    ['isletme kimligi', () => db.business.update({
      where: { id: businessId },
      data: {
        name: 'Silinmiş İşletme',
        slug: `silinmis-${suffix}`,
        description: null,
        phone: '',
        email: null,
        website: null,
        avatarUrl: null,
        coverUrl: null,
        isActive: false,
        isApproved: false,
      },
    })],

    // Personel kisisel bilgileri; kullanici bagi da koparilir.
    ['personel bilgileri', () => db.staff.updateMany({
      where: { businessId },
      data: {
        firstName: 'Silinmiş',
        lastName: 'Personel',
        avatarUrl: null,
        bio: null,
        userId: null,
        isActive: false,
      },
    })],

    // Musteri defterindeki kisisel veriler. Kayit ayrica PASIFE alinir:
    // onceden yalnizca anonimlesiyordu ve "Silinmis" adiyla aktif, aranabilir
    // bir satir olarak defterde duruyordu. Silinmis bir isletmenin defteri
    // zaten kimseye gorunmemeli; gorunurse de bu satirlarin listede isi yok.
    ['musteri defteri', () => db.manualCustomer.updateMany({
      where: { businessId },
      data: {
        firstName: 'Silinmiş',
        lastName: null,
        phone: null,
        email: null,
        notes: null,
        linkedUserId: null,
        isActive: false,
      },
    })],

    // Kisisel gorseller — muhasebe degeri yok, bagimliligi yok.
    ['gorseller', () => db.businessImage.deleteMany({ where: { businessId } })],
    ['portfolyo', () => db.businessPortfolioImage.deleteMany({ where: { businessId } })],
    ['sosyal hesaplar', () => db.businessSocialLink.deleteMany({ where: { businessId } })],
    ['adres', () => db.businessAddress.deleteMany({ where: { businessId } })],

    // Entegrasyonlar ve bildirim hedefleri.
    ['takvim baglantisi', () => db.googleCalendarConnection.deleteMany({ where: { businessId } })],
    ['takvim yetki kayitlari', () => db.googleCalendarOAuthState.deleteMany({ where: { businessId } })],

    // ── Sonraki fazlarda eklenen moduller ─────────────────────────────────
    // Bolumler kisisel veri tasimaz ama isletme adini icerebilir.
    // @@unique([businessId, name]) yuzunden tek bir sabit ad kullanilamaz:
    // iki+ bolumu olan isletmede ikinci satir P2002 ile duser ve silme
    // "Kullanıcı silinemedi: [bolumler] Unique constraint failed" diye
    // yarida kalirdi. Kaynaklardaki gibi her satira kendi kimliginden
    // turetilen benzersiz bir ad verilir.
    ['bolumler', () => db.$executeRaw`
      UPDATE sections
      SET name = 'Bölüm ' || left(id::text, 8), is_active = false
      WHERE business_id = ${businessId}::uuid
    `],

    // Tedarikci iletisim bilgileri kisisel veri. Ad burada da
    // @@unique([businessId, name]) altinda: sabit ad ayni sekilde patlar.
    ['tedarikciler', () => db.$executeRaw`
      UPDATE suppliers
      SET name = 'Tedarikçi ' || left(id::text, 8), phone = NULL, email = NULL, notes = NULL
      WHERE business_id = ${businessId}::uuid
    `],

    // Kaynak adlari ("Ayse'nin odasi" gibi) kisisel veri icerebilir.
    // @@unique([businessId, name]) yuzunden tek bir sabit ad kullanilamaz;
    // her satira kendi kimliginden turetilen benzersiz bir ad verilir.
    ['kaynaklar', () => db.$executeRaw`
      UPDATE resources
      SET name = 'Silinmiş Kaynak ' || left(id::text, 8), notes = NULL, is_active = false
      WHERE business_id = ${businessId}::uuid
    `],

    // Bekleme listesi misafir iletisim bilgisi tasiyor ve muhasebe kaydi
    // degil; tamamen silinir.
    ['bekleme listesi teklifleri', () => db.waitlistOffer.deleteMany({
      where: { entry: { businessId } },
    })],
    ['bekleme listesi', () => db.waitlistEntry.deleteMany({ where: { businessId } })],

    // Kupon kodlari kisisel veri degil ama isletmeye ozel; kullanima kapatilir.
    ['kuponlar', () => db.coupon.updateMany({
      where: { businessId },
      data: { description: null, isActive: false },
    })],
  ]);
}

/**
 * Kullanici hesabini anonimlestirir.
 *
 * E-posta zorunlu ve benzersiz oldugu icin silinemez; cakismayan bir yer
 * tutucuya cevrilir. Telefon bosaltilir. Boylece kisi ayni e-posta ve telefonla
 * yeniden kayit olabilir. Sifre kullanilamaz hale getirilir, oturumlar iptal
 * edilir ve hesap pasife alinir (giris `isActive` kontrolunde reddedilir).
 */
export async function anonymizeUserAccount(
  db: DbClient,
  userId: string,
  ownedBusinessId?: string | null,
): Promise<void> {
  if (ownedBusinessId) {
    await anonymizeBusinessRecords(db, ownedBusinessId);
  }

  const suffix = uniqueSuffix();

  await runSteps([
    // Musterinin hesabi silinince, isletmelerin defterinde ona bagli duran
    // kayitlar PASIFE ALINIR — isletmenin kendi silmesiyle ayni yol.
    // Onceden dokunulmuyordu: kayit defterde kaliyor, adi "Silinmis
    // Kullanici" olmus bir kisiyi gosteriyordu. Aranamaz, ulasilamaz, randevu
    // alamaz bir satirin listede durmasinin kimseye faydasi yok.
    // Gecmis randevu ve adisyon baglari korunur (kayit silinmiyor, gizleniyor);
    // muhasebe gecmisi bozulmaz.
    ['bagli defter kayitlari', () => db.manualCustomer.updateMany({
      where: { linkedUserId: userId },
      data: { isActive: false, linkedUserId: null },
    })],
    ['kullanici bilgileri', () => db.user.update({
      where: { id: userId },
      data: {
        email: `silinmis-${suffix}@randvy.invalid`,
        phone: null,
        firstName: 'Silinmiş',
        lastName: 'Kullanıcı',
        avatarUrl: null,
        // Girisi imkansiz kil: hash dogrulanamayacak rastgele bir deger.
        passwordHash: `deleted:${randomBytes(32).toString('hex')}`,
        refreshToken: null,
        isActive: false,
      },
    })],
  ]);
}
