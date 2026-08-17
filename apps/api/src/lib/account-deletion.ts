import type { Prisma } from '@prisma/client';

/**
 * Bir isletmenin tum kayitlarini siler.
 *
 * Bagli kayitlar isletmeden ONCE, bagimlilik sirasina gore tek tek silinir.
 * Onceden yalnizca RESTRICT olanlar elle siliniyor, gerisi `business.delete()`
 * ile cascade birakiliyordu; ama bu tek ifade 35 tabloyu birden siliyor ve cok
 * kayitli isletmelerde veritabani seviyesinde dusuyordu
 * (PrismaClientUnknownRequestError). Adimlara bolunce her ifade kucuk kaliyor.
 *
 * Hem admin panelindeki silme hem de kullanicinin kendi hesabini silmesi ayni
 * yoldan gecer; iki ayri kopya tutulursa biri gunceenmeden kaliyordu.
 */
export async function deleteBusinessRecords(
  tx: Prisma.TransactionClient,
  businessId: string,
): Promise<void> {
  const biz = { businessId };

  // 1) Paketler — customer_packages ve services'e RESTRICT ile bagli.
  await tx.appointmentPackageUsage.deleteMany({ where: { customerPackage: biz } });
  await tx.packageLedgerEntry.deleteMany({ where: { customerPackage: biz } });
  await tx.customerPackageItem.deleteMany({ where: { customerPackage: biz } });
  await tx.customerPackage.deleteMany({ where: biz });
  await tx.packageTemplateStaff.deleteMany({ where: { template: biz } });
  await tx.packageTemplateItem.deleteMany({ where: { template: biz } });
  await tx.packageTemplate.deleteMany({ where: biz });

  // 2) Randevular — business/service/staff'a RESTRICT ile bagli.
  //    appointment_services, reviews ve takvim olaylari bunlarla cascade gider.
  await tx.googleCalendarEvent.deleteMany({ where: { appointment: biz } });
  await tx.review.deleteMany({ where: biz });
  await tx.appointment.deleteMany({ where: biz });

  // 3) Satis ve muhasebe kayitlari.
  await tx.checkoutPayment.deleteMany({ where: biz });
  await tx.checkoutItem.deleteMany({ where: { checkout: biz } });
  await tx.checkout.deleteMany({ where: biz });
  await tx.expense.deleteMany({ where: biz });
  await tx.expenseCategory.deleteMany({ where: biz });

  // 4) Personel ve hizmetler.
  await tx.timeOff.deleteMany({ where: biz });
  await tx.staffWorkHour.deleteMany({ where: { staff: biz } });
  await tx.staffService.deleteMany({ where: { staff: biz } });
  await tx.staff.deleteMany({ where: biz });
  await tx.campaignService.deleteMany({ where: { campaign: biz } });
  await tx.campaign.deleteMany({ where: biz });
  await tx.service.deleteMany({ where: biz });
  await tx.serviceCategory.deleteMany({ where: biz });

  // 5) Musteri ve profil kayitlari.
  await tx.manualCustomer.deleteMany({ where: biz });
  await tx.customerFavorite.deleteMany({ where: biz });
  await tx.businessImage.deleteMany({ where: biz });
  await tx.businessPortfolioImage.deleteMany({ where: biz });
  await tx.businessHour.deleteMany({ where: biz });
  await tx.businessSocialLink.deleteMany({ where: biz });
  await tx.businessAddress.deleteMany({ where: biz });

  // 6) Abonelik, odeme ve entegrasyonlar.
  await tx.paymentAttempt.deleteMany({ where: biz });
  // Payment isletmeye degil aboneliğe bagli.
  await tx.payment.deleteMany({ where: { subscription: biz } });
  await tx.subscription.deleteMany({ where: biz });
  await tx.googleCalendarEvent.deleteMany({ where: { connection: biz } });
  await tx.googleCalendarConnection.deleteMany({ where: biz });
  await tx.googleCalendarOAuthState.deleteMany({ where: biz });
  await tx.abuseReport.deleteMany({ where: { targetBusinessId: businessId } });
  await tx.adminNote.deleteMany({ where: biz });

  await tx.business.delete({ where: { id: businessId } });
}

/**
 * Bir kullanici kaydini ve onu silmeyi ENGELLEYEN baglantilari temizler.
 *
 * Veritabaninda `users` tablosuna RESTRICT ile bagli uc kolon var:
 *  - `businesses.owner_id`      -> isletme once silinir (asagida)
 *  - `reviews.customer_id`      -> ZORUNLU kolon, yorumlar silinir
 *  - `appointments.customer_id` -> NULL kabul ediyor, bagi koparilir
 *
 * Randevular silinmez, yalnizca musteri bagi kaldirilir: o randevu baska bir
 * isletmenin gecmisi ve cirosu; hesap silindi diye onlarin kaydi bozulmamali.
 *
 * Bu temizlik yapilmadan `user.delete()` foreign key hatasi veriyordu; hesabini
 * silmek isteyen kullanici "Hesap silinemedi" hatasi aliyordu.
 */
export async function deleteUserAccount(
  tx: Prisma.TransactionClient,
  userId: string,
  ownedBusinessId?: string | null,
): Promise<void> {
  if (ownedBusinessId) {
    await deleteBusinessRecords(tx, ownedBusinessId);
  }

  await tx.review.deleteMany({ where: { customerId: userId } });
  await tx.appointment.updateMany({
    where: { customerId: userId },
    data: { customerId: null },
  });

  // Silinen hesabin e-postasi ve telefonu unique oldugu icin kayit tamamen
  // kaldirilir; boylece ayni bilgilerle yeniden kayit olunabilir.
  await tx.user.delete({ where: { id: userId } });
}
