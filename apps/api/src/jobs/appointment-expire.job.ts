/**
 * Geçmiş bekleyen randevuları otomatik NO_SHOW yapan cron job.
 *
 * Sorun: Bir randevu PENDING durumunda kaldıysa ve saati geçtiyse,
 * panelde hala "Onay Bekliyor" gözüküyor. Halbuki o randevu fiili olarak geçmiş.
 *
 * Çözüm: Her 5 dakikada bir endTime < now olan PENDING'leri NO_SHOW'a çevir.
 */
import cron from 'node-cron';
import { prisma } from '@appointly/database';
import { AppointmentStatus } from '@prisma/client';

async function expirePendingAppointments() {
  const now = new Date();
  const result = await prisma.appointment.updateMany({
    where: {
      status: AppointmentStatus.PENDING,
      endTime: { lt: now },
    },
    data: { status: AppointmentStatus.NO_SHOW },
  });
  if (result.count > 0) {
    console.log(
      `[appointment-expire] ${result.count} geçmiş PENDING randevu NO_SHOW'a alındı`,
    );
  }
}

export function startAppointmentExpireJob() {
  // İlk başlangıçta bir kez çalıştır
  void expirePendingAppointments().catch((err) => {
    console.error('[appointment-expire] İlk çalıştırma hatası:', err);
  });

  // Sonra her 5 dakikada bir tekrar
  cron.schedule('*/5 * * * *', () => {
    void expirePendingAppointments().catch((err) => {
      console.error('[appointment-expire] Cron hatası:', err);
    });
  });

  console.log('[appointment-expire] Job başlatıldı — her 5 dakikada çalışacak');
}
