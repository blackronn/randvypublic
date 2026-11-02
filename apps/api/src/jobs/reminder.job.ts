import cron from 'node-cron';
import { prisma } from '@appointly/database';
import { AppointmentStatus } from '@prisma/client';
import { sendSMS } from '../utils/sms.service.js';
import { sendTwoHourAppointmentReminderWhatsApp } from '../utils/whatsapp.service.js';
import { sendPushNotification } from '../utils/push.service.js';
import { customerCanReceivePush } from '../utils/appointment-confirmation.js';
import { notificationsService } from '../modules/notifications/notifications.service.js';
import { formatIstanbulDateTR, formatIstanbulTimeTR } from '../utils/time.js';
import { canUseBusinessWhatsApp } from '../modules/businesses/business-whatsapp-settings.js';
import { sendEmail } from '../utils/email.service.js';
import { appointmentReminderEmail } from '../utils/email.templates.js';

function formatDateTR(date: Date): string {
  return formatIstanbulDateTR(date, {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

function formatTimeTR(date: Date): string {
  return formatIstanbulTimeTR(date);
}

function getTwoHourReminderRange(): { start: Date; end: Date } {
  const now = new Date();
  return {
    start: new Date(now.getTime() + 110 * 60 * 1000),
    end: new Date(now.getTime() + 130 * 60 * 1000),
  };
}

async function sendTwoHourReminders(): Promise<void> {
  try {
    console.log('[two-hour-reminder-job] Basliyor...');

    const { start, end } = getTwoHourReminderRange();

    const appointments = await prisma.appointment.findMany({
      where: {
        status: AppointmentStatus.CONFIRMED,
        twoHourReminderSentAt: null,
        startTime: { gte: start, lte: end },
      },
      include: {
        customer: { select: { id: true, phone: true, firstName: true, email: true } },
        manualCustomer: { select: { phone: true, firstName: true, email: true } },
        business: {
          select: {
            name: true,
            phone: true,
            isActive: true,
            isApproved: true,
            whatsappReminderEnabled: true,
            subscription: { select: { status: true, endDate: true } },
          },
        },
        service: { select: { name: true } },
        services: {
          orderBy: { sortOrder: 'asc' },
          select: { service: { select: { name: true } } },
        },
      },
    });

  console.log(`[two-hour-reminder-job] ${appointments.length} randevu bulundu`);

  for (const appointment of appointments) {
    try {
      const phone = appointment.customer?.phone ?? appointment.manualCustomer?.phone ?? null;
      const email = appointment.customer?.email ?? appointment.manualCustomer?.email ?? null;
      const customerName =
        appointment.customer?.firstName ?? appointment.manualCustomer?.firstName ?? 'Musteri';

      const dateStr = formatDateTR(appointment.startTime);
      const timeStr = formatTimeTR(appointment.startTime);
      const serviceName = appointment.services.length
        ? appointment.services.map((service) => service.service.name).join(', ')
        : appointment.service.name;

      // E-posta doğrulamasını seçen misafir müşterilere hatırlatma doğrudan e-posta ile gider
      if (appointment.notificationChannel === 'EMAIL' && email) {
        const tpl = appointmentReminderEmail(
          customerName,
          appointment.business.name,
          dateStr,
          timeStr,
          appointment.business.phone ?? '',
          serviceName,
        );
        void sendEmail({
          to: email,
          subject: tpl.subject,
          html: tpl.html,
        });

        await prisma.appointment.update({
          where: { id: appointment.id },
          data: { twoHourReminderSentAt: new Date() },
        });
        continue;
      }

      if (!phone) {
        console.log('[two-hour-reminder-job] Telefonu olmayan randevu atlandi:', appointment.id);
        await prisma.appointment.update({
          where: { id: appointment.id },
          data: { twoHourReminderSentAt: new Date() },
        });
        continue;
      }

      // Push alabilen uygulama kullanıcısına ücretli kanal gönderme.
      const canPush = await customerCanReceivePush(appointment.customer?.id ?? null);
      const whatsappAllowed = appointment.business.whatsappReminderEnabled
        && canUseBusinessWhatsApp(appointment.business);

      // İşletmenin takvimden eklediği manuel randevularda, ayar açıksa
      // müşterinin telefonuna WhatsApp gönder; bağlı hesap push alsa da atlama.
      if ((!canPush || appointment.isManual) && whatsappAllowed) {
        const sentViaWhatsApp = await sendTwoHourAppointmentReminderWhatsApp({
          toPhoneE164: phone,
          customerName,
          businessName: appointment.business.name,
          serviceName,
          dateStr,
          timeStr,
          businessPhone: appointment.business.phone,
        });

        if (!sentViaWhatsApp) {
          void sendSMS(
            phone,
            `Sayin ${customerName}, randevunuzu hatirlatiriz. ${appointment.business.name} isletmesinde randevunuz bulunmaktadir, hatirlatiriz. Randvy kullandiginiz icin tesekkur ederiz.`,
          );
        }
      }

      if (appointment.customer?.id) {
        void sendPushNotification(
          appointment.customer.id,
          'Randevunuz yaklasiyor',
          `${appointment.business.name} - ${dateStr} ${timeStr}`,
          { appointmentId: appointment.id },
        );

        notificationsService.dispatchAsync({
          userId: appointment.customer.id,
          type: 'APPOINTMENT_REMINDER',
          title: 'Randevunuz yaklasiyor',
          body: `${appointment.business.name} - ${dateStr} ${timeStr}`,
          data: { appointmentId: appointment.id },
          sendPush: false,
        });
      }

      await prisma.appointment.update({
        where: { id: appointment.id },
        data: { twoHourReminderSentAt: new Date() },
      });
    } catch (err) {
      console.error('[two-hour-reminder-job] Randevu hatirlatma hatasi:', appointment.id, err);
    }
  }

    console.log('[two-hour-reminder-job] Tamamlandi');
  } catch (err) {
    console.error('[two-hour-reminder-job] Genel hata:', err);
  }
}

export function startReminderJob(): void {
  const enabled = process.env.REMINDER_CRON_ENABLED !== 'false';
  if (!enabled) {
    console.log('[reminder-job] Devre dışı (REMINDER_CRON_ENABLED=false)');
    return;
  }

  // 06:00 ile 22:59 arasında çalışır (06:00'da başlayan job saat 08:00 randevularını kapsar; gece 23:00-06:00 arası durur)
  cron.schedule('*/20 6-22 * * *', () => {
    void sendTwoHourReminders().catch((err) => {
      console.error('[reminder-job] Cron hatası:', err);
    });
  }, {
    timezone: 'Europe/Istanbul',
  });

  console.log('[reminder-job] Zamanlandı: 06:00-22:00 arası her 20 dakikada');
}
