import type { Prisma, PrismaClient } from '@prisma/client';

/**
 * Silme islemlerinde kullanilan istemci: hem `prisma` hem de bir transaction
 * istemcisi verilebilir.
 */
type DbClient = PrismaClient | Prisma.TransactionClient;

/** Tek bir silme adimi. Hata mesajinda hangi adimin dustugu gorunsun diye adlandirilir. */
type Step = [label: string, run: () => Promise<unknown>];

/**
 * Adimlari sirayla calistirir; hata olursa hangi adimda oldugunu mesaja ekler.
 *
 * Adimlar TEK BIR interaktif transaction icinde calistirilmiyor. Cok kayitli bir
 * isletmede butun silme zinciri tek transaction'a sigdirilinca islem
 * veritabani/baglanti havuzu tarafindan suresi dolmus sayiliyor ve Prisma bunu
 * bilinen bir koda eslemeden `PrismaClientUnknownRequestError` olarak firlatiyordu.
 * Her adim kendi ifadesi olarak calisinca bu sinir ortadan kalkiyor.
 *
 * Atomiklik yerine tamamlanabilirlik tercih edildi: bir adim dusse bile onceki
 * adimlar kalici olur ve islem tekrar denendiginde kaldigi yerden tamamlanir.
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

/**
 * Bir isletmenin tum kayitlarini siler.
 *
 * Bagli kayitlar isletmeden ONCE, bagimlilik sirasina gore temizlenir. Sema
 * `appointments -> businesses/services/staff` ve `customer_packages -> businesses`
 * baglantilarini RESTRICT tutuyor; ayrica `package_template_items -> services`
 * de RESTRICT. Bunlar temizlenmeden isletme satiri silinemiyor.
 */
export async function deleteBusinessRecords(db: DbClient, businessId: string): Promise<void> {
  const biz = { businessId };

  await runSteps([
    // 1) Paketler — customer_packages ve services'e RESTRICT ile bagli.
    ['paket kullanimlari', () => db.appointmentPackageUsage.deleteMany({ where: { customerPackage: biz } })],
    ['paket hareketleri', () => db.packageLedgerEntry.deleteMany({ where: { customerPackage: biz } })],
    ['paket kalemleri', () => db.customerPackageItem.deleteMany({ where: { customerPackage: biz } })],
    ['musteri paketleri', () => db.customerPackage.deleteMany({ where: biz })],
    ['sablon personeli', () => db.packageTemplateStaff.deleteMany({ where: { template: biz } })],
    ['sablon kalemleri', () => db.packageTemplateItem.deleteMany({ where: { template: biz } })],
    ['paket sablonlari', () => db.packageTemplate.deleteMany({ where: biz })],

    // 2) Randevular — appointment_services ve yorumlar bunlara bagli.
    ['takvim olaylari', () => db.googleCalendarEvent.deleteMany({ where: { appointment: biz } })],
    ['yorumlar', () => db.review.deleteMany({ where: biz })],
    ['randevular', () => db.appointment.deleteMany({ where: biz })],

    // 3) Satis ve muhasebe.
    ['tahsilatlar', () => db.checkoutPayment.deleteMany({ where: biz })],
    ['adisyon kalemleri', () => db.checkoutItem.deleteMany({ where: { checkout: biz } })],
    ['adisyonlar', () => db.checkout.deleteMany({ where: biz })],
    ['masraflar', () => db.expense.deleteMany({ where: biz })],
    ['masraf kategorileri', () => db.expenseCategory.deleteMany({ where: biz })],

    // 4) Personel ve hizmetler.
    ['izinler', () => db.timeOff.deleteMany({ where: biz })],
    ['calisma saatleri', () => db.staffWorkHour.deleteMany({ where: { staff: biz } })],
    ['personel hizmetleri', () => db.staffService.deleteMany({ where: { staff: biz } })],
    ['personel', () => db.staff.deleteMany({ where: biz })],
    ['kampanya hizmetleri', () => db.campaignService.deleteMany({ where: { campaign: biz } })],
    ['kampanyalar', () => db.campaign.deleteMany({ where: biz })],
    ['hizmetler', () => db.service.deleteMany({ where: biz })],
    ['hizmet kategorileri', () => db.serviceCategory.deleteMany({ where: biz })],

    // 5) Musteri ve profil kayitlari.
    ['manuel musteriler', () => db.manualCustomer.deleteMany({ where: biz })],
    ['favoriler', () => db.customerFavorite.deleteMany({ where: biz })],
    ['gorseller', () => db.businessImage.deleteMany({ where: biz })],
    ['portfolyo', () => db.businessPortfolioImage.deleteMany({ where: biz })],
    ['calisma takvimi', () => db.businessHour.deleteMany({ where: biz })],
    ['sosyal hesaplar', () => db.businessSocialLink.deleteMany({ where: biz })],
    ['adres', () => db.businessAddress.deleteMany({ where: biz })],

    // 6) Abonelik, odeme ve entegrasyonlar.
    ['odeme denemeleri', () => db.paymentAttempt.deleteMany({ where: biz })],
    ['odemeler', () => db.payment.deleteMany({ where: { subscription: biz } })],
    ['abonelikler', () => db.subscription.deleteMany({ where: biz })],
    ['takvim baglantisi olaylari', () => db.googleCalendarEvent.deleteMany({ where: { connection: biz } })],
    ['takvim baglantisi', () => db.googleCalendarConnection.deleteMany({ where: biz })],
    ['takvim yetki kayitlari', () => db.googleCalendarOAuthState.deleteMany({ where: biz })],
    ['sikayet kayitlari', () => db.abuseReport.deleteMany({ where: { targetBusinessId: businessId } })],
    ['admin notlari', () => db.adminNote.deleteMany({ where: biz })],

    ['isletme', () => db.business.delete({ where: { id: businessId } })],
  ]);
}

/**
 * Bir kullanici kaydini ve onu silmeyi ENGELLEYEN baglantilari temizler.
 *
 * `users` tablosuna RESTRICT ile bagli uc kolon var:
 *  - `businesses.owner_id`      -> isletme once silinir
 *  - `reviews.customer_id`      -> ZORUNLU kolon, yorumlar silinir
 *  - `appointments.customer_id` -> NULL kabul ediyor, bagi koparilir
 *
 * Randevular silinmez, yalnizca musteri bagi kaldirilir: o randevu baska bir
 * isletmenin gecmisi ve cirosu; hesap silindi diye onlarin kaydi bozulmamali.
 */
export async function deleteUserAccount(
  db: DbClient,
  userId: string,
  ownedBusinessId?: string | null,
): Promise<void> {
  if (ownedBusinessId) {
    await deleteBusinessRecords(db, ownedBusinessId);
  }

  await runSteps([
    ['kullanici yorumlari', () => db.review.deleteMany({ where: { customerId: userId } })],
    ['musteri randevu bagi', () => db.appointment.updateMany({
      where: { customerId: userId },
      data: { customerId: null },
    })],
    // E-posta ve telefon unique oldugu icin kayit tamamen kaldirilir; boylece
    // ayni bilgilerle yeniden kayit olunabilir.
    ['kullanici', () => db.user.delete({ where: { id: userId } })],
  ]);
}
