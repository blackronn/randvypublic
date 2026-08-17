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

  // AppointmentService kayitlari Appointment ile Cascade silinir.
  await tx.appointment.deleteMany({ where: { businessId } });
  await tx.business.delete({ where: { id: businessId } });
}
