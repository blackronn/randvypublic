/**
 * Geçmiş randevular için bakım job'u.
 *
 * - Süresi geçen PENDING kayıtları panelde bekletmemek için NO_SHOW'a taşır.
 *   Bunlara noShowMarkedAt yazılmaz; müşteri engeline yalnızca personelin açıkça
 *   "Gelmedi" işaretlediği randevular dahil edilir.
 * - Bitişinden iki saat sonra hâlâ CONFIRMED olan randevuları COMPLETED yapar ve
 *   hesap sahibi müşteriye işletmeyi puanlama bildirimi yollar.
 */
import cron from 'node-cron';
import { prisma } from '@appointly/database';
import { AppointmentStatus } from '@prisma/client';
import { notificationsService } from '../modules/notifications/notifications.service.js';
import { syncAppointmentToGoogleCalendar } from '../modules/calendar/google-calendar.service.js';

export const AUTO_COMPLETE_DELAY_MS = 2 * 60 * 60 * 1000;

export function automaticCompletionCutoff(now = new Date()): Date {
  return new Date(now.getTime() - AUTO_COMPLETE_DELAY_MS);
}

async function expirePendingAppointments(now = new Date()) {
  const result = await prisma.appointment.updateMany({
    where: {
      status: AppointmentStatus.PENDING,
      endTime: { lt: now },
    },
    data: { status: AppointmentStatus.NO_SHOW },
  });
  if (result.count > 0) {
    console.log(`[appointment-maintenance] ${result.count} geçmiş PENDING randevu kapatıldı`);
  }
}

async function autoCompleteConfirmedAppointments(now = new Date()) {
  const cutoff = automaticCompletionCutoff(now);
  const appointments = await prisma.appointment.findMany({
    where: {
      status: AppointmentStatus.CONFIRMED,
      endTime: { lte: cutoff },
    },
    select: {
      id: true,
      customerId: true,
      business: { select: { name: true } },
    },
  });

  let completed = 0;
  for (const appointment of appointments) {
    // Birden fazla Railway instance'i aynı anda çalışsa bile yalnızca bir tanesi
    // durumu değiştirsin ve tek puanlama bildirimi üretsin.
    const changed = await prisma.appointment.updateMany({
      where: {
        id: appointment.id,
        status: AppointmentStatus.CONFIRMED,
        endTime: { lte: cutoff },
      },
      data: { status: AppointmentStatus.COMPLETED },
    });
    if (changed.count !== 1) continue;

    completed += 1;
    if (appointment.customerId) {
      notificationsService.dispatchAsync({
        userId: appointment.customerId,
        type: 'SYSTEM',
        title: 'Randevun nasıldı?',
        body: `${appointment.business.name} deneyimini değerlendirerek diğer müşterilere yardımcı ol.`,
        data: {
          appointmentId: appointment.id,
          inviteReview: true,
          action: 'REVIEW_REQUEST',
        },
      });
    }

    void syncAppointmentToGoogleCalendar(appointment.id).catch(() => {
      // Takvim entegrasyonu bakım job'unu durdurmasın.
    });
  }

  if (completed > 0) {
    console.log(`[appointment-maintenance] ${completed} randevu otomatik tamamlandı`);
  }
}

async function runAppointmentMaintenance() {
  const now = new Date();
  await expirePendingAppointments(now);
  await autoCompleteConfirmedAppointments(now);
}

export function startAppointmentExpireJob() {
  void runAppointmentMaintenance().catch((err) => {
    console.error('[appointment-maintenance] İlk çalıştırma hatası:', err);
  });

  cron.schedule('*/5 * * * *', () => {
    void runAppointmentMaintenance().catch((err) => {
      console.error('[appointment-maintenance] Cron hatası:', err);
    });
  });

  console.log('[appointment-maintenance] Job başlatıldı — her 5 dakikada çalışacak');
}
