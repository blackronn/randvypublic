import cron from 'node-cron';
import { prisma } from '@appointly/database';
import { AppointmentStatus } from '@prisma/client';
import { appointmentReminderEmail, sendEmail } from '../utils/email.service.js';
import { appointmentReminderSMS, sendSMS } from '../utils/sms.service.js';
import {
  sendAppointmentReminderWhatsApp,
  sendTwoHourAppointmentReminderWhatsApp,
} from '../utils/whatsapp.service.js';
import { sendPushNotification } from '../utils/push.service.js';
import { customerCanReceivePush } from '../utils/appointment-confirmation.js';
import { notificationsService } from '../modules/notifications/notifications.service.js';
import { formatIstanbulDateTR, formatIstanbulTimeTR, getIstanbulDateRange, getLocalDateString } from '../utils/time.js';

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

function getTomorrowRange(): { start: Date; end: Date } {
  const now = new Date();
  const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  return getIstanbulDateRange(getLocalDateString(tomorrow));
}

function getTwoHourReminderRange(): { start: Date; end: Date } {
  const now = new Date();
  return {
    start: new Date(now.getTime() + 110 * 60 * 1000),
    end: new Date(now.getTime() + 130 * 60 * 1000),
  };
}

async function sendReminders(): Promise<void> {
  console.log('[reminder-job] Başlıyor...');

  const { start, end } = getTomorrowRange();

  const appointments = await prisma.appointment.findMany({
    where: {
      status: AppointmentStatus.CONFIRMED,
      reminderSentAt: null,
      startTime: { gte: start, lte: end },
    },
    include: {
      customer: { select: { id: true, email: true, phone: true, firstName: true } },
      manualCustomer: { select: { email: true, phone: true, firstName: true } },
      business: { select: { name: true, phone: true } },
      service: { select: { name: true } },
    },
  });

  console.log(`[reminder-job] ${appointments.length} randevu bulundu`);

  for (const appointment of appointments) {
    try {
      const customer = appointment.customer;
      const manualCustomer = appointment.manualCustomer;
      if (!customer && !manualCustomer) {
        console.log('[reminder-job] Musterisi olmayan randevu atlandi:', appointment.id);
        continue;
      }

      const dateStr = formatDateTR(appointment.startTime);
      const timeStr = formatTimeTR(appointment.startTime);
      const customerName = customer?.firstName ?? manualCustomer?.firstName ?? 'Musteri';
      const customerPhone = customer?.phone ?? manualCustomer?.phone ?? null;
      const customerEmail = customer?.email ?? manualCustomer?.email ?? null;

      if (customerEmail) {
        const emailTpl = appointmentReminderEmail(
          customerName,
          appointment.business.name,
          dateStr,
          timeStr,
          appointment.business.phone,
        );
        void sendEmail({
          to: customerEmail,
          subject: emailTpl.subject,
          html: emailTpl.html,
        });
      }

      // Push alabilen uygulama kullanıcısına ücretli kanal (WhatsApp/SMS) gönderme —
      // aşağıdaki push + uygulama içi bildirim yeterli.
      const canPush = await customerCanReceivePush(customer?.id ?? null);

      if (customerPhone && !canPush) {
        const sentViaWhatsApp = await sendAppointmentReminderWhatsApp({
          toPhoneE164: customerPhone,
          customerName,
          businessName: appointment.business.name,
          dateStr,
          timeStr,
          businessPhone: appointment.business.phone,
        });

        if (!sentViaWhatsApp) {
          void sendSMS(
            customerPhone,
            appointmentReminderSMS(appointment.business.name, dateStr, timeStr),
          );
        }
      }

      if (customer) {
        void sendPushNotification(
          customer.id,
          'Yarın randevunuz var',
          `${appointment.business.name} — ${dateStr} ${timeStr}`,
          { appointmentId: appointment.id },
        );

        notificationsService.dispatchAsync({
          userId: customer.id,
          type: 'APPOINTMENT_REMINDER',
          title: 'Yarın randevunuz var',
          body: `${appointment.business.name} — ${dateStr} ${timeStr}`,
          data: { appointmentId: appointment.id },
          sendPush: false,
        });
      }

      await prisma.appointment.update({
        where: { id: appointment.id },
        data: { reminderSentAt: new Date() },
      });
    } catch (err) {
      console.error('[reminder-job] Randevu hatırlatma hatası:', appointment.id, err);
    }
  }

  console.log('[reminder-job] Tamamlandı');
}

async function sendTwoHourReminders(): Promise<void> {
  console.log('[two-hour-reminder-job] Basliyor...');

  const { start, end } = getTwoHourReminderRange();

  const appointments = await prisma.appointment.findMany({
    where: {
      status: AppointmentStatus.CONFIRMED,
      twoHourReminderSentAt: null,
      startTime: { gte: start, lte: end },
    },
    include: {
      customer: { select: { id: true, phone: true, firstName: true } },
      manualCustomer: { select: { phone: true, firstName: true } },
      business: { select: { name: true, phone: true } },
      service: { select: { name: true } },
    },
  });

  console.log(`[two-hour-reminder-job] ${appointments.length} randevu bulundu`);

  for (const appointment of appointments) {
    try {
      const phone = appointment.customer?.phone ?? appointment.manualCustomer?.phone ?? null;
      const customerName =
        appointment.customer?.firstName ?? appointment.manualCustomer?.firstName ?? 'Musteri';

      if (!phone) {
        console.log('[two-hour-reminder-job] Telefonu olmayan randevu atlandi:', appointment.id);
        await prisma.appointment.update({
          where: { id: appointment.id },
          data: { twoHourReminderSentAt: new Date() },
        });
        continue;
      }

      const dateStr = formatDateTR(appointment.startTime);
      const timeStr = formatTimeTR(appointment.startTime);

      // Push alabilen uygulama kullanıcısına ücretli kanal gönderme.
      const canPush = await customerCanReceivePush(appointment.customer?.id ?? null);

      if (!canPush) {
        const sentViaWhatsApp = await sendTwoHourAppointmentReminderWhatsApp({
          toPhoneE164: phone,
          customerName,
          businessName: appointment.business.name,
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
}

export function startReminderJob(): void {
  const enabled = process.env.REMINDER_CRON_ENABLED !== 'false';
  if (!enabled) {
    console.log('[reminder-job] Devre dışı (REMINDER_CRON_ENABLED=false)');
    return;
  }

  cron.schedule('0 20 * * *', () => {
    void sendReminders();
  });

  cron.schedule('*/20 * * * *', () => {
    void sendTwoHourReminders();
  });

  console.log('[reminder-job] Zamanlandı: her gün 20:00');
}
