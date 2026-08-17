import type { Prisma } from '@prisma/client';

/**
 * Bir isletmenin tum kayitlarini siler.
 *
 * Silme sirasi onemli: sema Appointment -> Business/Service/Staff ve
 * CustomerPackage -> Business baglantilarini RESTRICT tutuyor, bu yuzden bu
 * kayitlar isletmeden ONCE elle silinir. Geri kalan tablolar (adisyon, tahsilat,
 * masraf, personel, hizmet, manuel musteri, yorum...) Business silinince
 * Cascade ile gider.
 *
 * Hem admin panelindeki silme hem de kullanicinin kendi hesabini silmesi ayni
 * yoldan gecer; iki ayri kopya tutulursa biri gunceenmeden kaliyordu.
 */
export async function deleteBusinessRecords(
  tx: Prisma.TransactionClient,
  businessId: string,
): Promise<void> {
  await tx.appointmentPackageUsage.deleteMany({
    where: { customerPackage: { businessId } },
  });
  await tx.packageLedgerEntry.deleteMany({
    where: { customerPackage: { businessId } },
  });
  await tx.customerPackageItem.deleteMany({
    where: { customerPackage: { businessId } },
  });
  await tx.customerPackage.deleteMany({ where: { businessId } });

  // Paket sablonu kalemleri hizmetlere RESTRICT ile bagli. Isletme silinince
  // hizmetler ve sablonlar birlikte cascade siliniyor; sira garanti olmadigi
  // icin hizmet once silinmeye calisilinca kisit patliyor ve tum islem
  // "Sunucu hatasi" ile dusuyordu. Once sablonlari temizliyoruz.
  await tx.packageTemplateItem.deleteMany({ where: { template: { businessId } } });
  await tx.packageTemplate.deleteMany({ where: { businessId } });

  // AppointmentService kayitlari Appointment ile Cascade silinir.
  await tx.appointment.deleteMany({ where: { businessId } });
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
