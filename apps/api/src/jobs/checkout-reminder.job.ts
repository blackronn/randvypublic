/**
 * Checkout Hatırlatma Job
 * Her saat çalışır:
 * - Status CONFIRMED + endTime > 30 dk geçmiş + checkout kaydı yok
 * → İşletme sahibine push notification: "X randevusu için checkout almayı unuttun"
 */
import cron from 'node-cron';
import { prisma } from '@appointly/database';
import { AppointmentStatus } from '@prisma/client';
import { notificationsService } from '../modules/notifications/notifications.service.js';

async function checkPendingCheckouts(): Promise<void> {
  const now = new Date();
  const thirtyMinAgo = new Date(now.getTime() - 30 * 60 * 1000);
  const sixHoursAgo  = new Date(now.getTime() - 6 * 60 * 60 * 1000);

  // CONFIRMED, bitmiş, ama checkout kaydı olmayan randevular
  // Son 6 saat içinde bitmiş olanlara odaklan (eski randevuları her seferinde bildirmemek için)
  const candidates = await prisma.appointment.findMany({
    where: {
      status: AppointmentStatus.CONFIRMED,
      endTime: { lte: thirtyMinAgo, gte: sixHoursAgo },
      checkout: { is: null }, // checkout yok
      business: { checkoutReminderEnabled: true },
      // reminderSentAt benzeri bir alan yok → spam önlemek için data tracking yapacağız
    },
    include: {
      business: { select: { id: true, name: true, ownerId: true, checkoutReminderEnabled: true } },
      customer: { select: { firstName: true, lastName: true } },
      manualCustomer: { select: { firstName: true, lastName: true } },
      service:  { select: { name: true } },
      services: {
        orderBy: { sortOrder: 'asc' },
        select: { service: { select: { name: true } } },
      },
    },
    take: 50,
  });

  if (candidates.length === 0) {
    return;
  }

  // Spam önleme: aynı appointmentId için son 4 saat içinde bildirim attıysak atlayalım
  // Title bazlı basit kontrol (JSONB path yerine, daha güvenli)
  const recentNotifications = await prisma.notification.findMany({
    where: {
      type: 'SYSTEM',
      title: 'Checkout Bekliyor',
      createdAt: { gte: new Date(now.getTime() - 4 * 60 * 60 * 1000) },
    },
    select: { data: true },
  });
  const notifiedAppts = new Set(
    recentNotifications
      .map((n) => (n.data as { appointmentId?: string } | null)?.appointmentId)
      .filter(Boolean),
  );

  let notified = 0;
  for (const appt of candidates) {
    if (notifiedAppts.has(appt.id)) continue;

    const customer = appt.customer ?? appt.manualCustomer;
    const customerName = customer
      ? `${customer.firstName} ${customer.lastName ?? ''}`.trim()
      : (appt.walkInName || 'Müşteri');
    const serviceName = appt.services.length
      ? appt.services.map((service) => service.service.name).join(', ')
      : appt.service.name;

    notificationsService.dispatchAsync({
      userId: appt.business.ownerId,
      type: 'SYSTEM',
      title: 'Checkout Bekliyor',
      body: `${customerName} – ${serviceName} randevusu bitti. Checkout almayı unuttun mu?`,
      data: { kind: 'CHECKOUT_PENDING', appointmentId: appt.id, businessId: appt.business.id },
    });
    notified++;
  }

  if (notified > 0) {
    console.log(`[checkout-reminder] ${notified} checkout bildirimi gönderildi`);
  }
}

export function startCheckoutReminderJob(): void {
  const enabled = process.env.CHECKOUT_REMINDER_CRON_ENABLED !== 'false';
  if (!enabled) {
    console.log('[checkout-reminder] Devre dışı');
    return;
  }

  // 09:00 ile 23:00 arasında saat başlarında çalışır (dakika :00 diğer cron'larla ortak); gece DB'yi uyutur.
  cron.schedule('0 9-23 * * *', () => {
    void checkPendingCheckouts().catch((err) => {
      console.error('[checkout-reminder] Hata:', err);
    });
  }, {
    timezone: 'Europe/Istanbul',
  });

  console.log('[checkout-reminder] Zamanlandı: 09:00-23:00 arası her saat başı');
}
