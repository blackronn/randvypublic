import {
  appointmentCancelledEmail,
  appointmentConfirmedEmail,
  buildIcsEvent,
  emailChangedSecurityEmail,
  emailChangeCodeEmail,
  guestAppointmentOtpEmail,
  passwordResetEmail,
  sendEmail,
  welcomeEmail,
} from './email.service.js';
import {
  appointmentCancelledSMS,
  appointmentConfirmedSMS,
  sendSMS,
} from './sms.service.js';
import { notificationsService } from '../modules/notifications/notifications.service.js';
import type { NotificationType, Prisma } from '@prisma/client';
import { formatIstanbulDateTR, formatIstanbulTimeTR } from './time.js';

export async function notifyGuestAppointmentOtpEmail(
  email: string,
  firstName: string,
  businessName: string,
  code: string,
): Promise<void> {
  const tpl = guestAppointmentOtpEmail(firstName, businessName, code);
  await sendEmail({ to: email, subject: tpl.subject, html: tpl.html });
}

export async function notifyWelcomeEmail(
  email: string,
  firstName: string,
  verificationLink: string,
  code: string,
): Promise<void> {
  const tpl = welcomeEmail(firstName, verificationLink, code);
  await sendEmail({ to: email, subject: tpl.subject, html: tpl.html });
}

export async function notifyPasswordResetEmail(
  email: string,
  firstName: string,
  resetLink: string,
): Promise<void> {
  const tpl = passwordResetEmail(firstName, resetLink);
  await sendEmail({ to: email, subject: tpl.subject, html: tpl.html });
}

export async function notifyEmailChangeCode(
  email: string,
  firstName: string,
  code: string,
): Promise<void> {
  const tpl = emailChangeCodeEmail(firstName, code);
  await sendEmail({ to: email, subject: tpl.subject, html: tpl.html });
}

export async function notifyEmailChangedSecurity(
  email: string,
  firstName: string,
  newEmail: string,
): Promise<void> {
  const tpl = emailChangedSecurityEmail(firstName, newEmail);
  await sendEmail({ to: email, subject: tpl.subject, html: tpl.html });
}

export async function notifyAppointmentConfirmed(params: {
  customerId?: string | null;
  customerEmail: string;
  customerPhone: string | null;
  customerName: string;
  businessName: string;
  serviceName: string;
  staffName: string;
  startTime: Date;
  endTime: Date;
  appointmentId: string;
  location?: string;
  /**
   * Ücretli SMS'i atla. Uygulamada oturum açmış ve push alabilen kullanıcı için
   * kullanılır: push + uygulama içi bildirim zaten gitti, e-posta .ics için
   * gönderilir ama SMS'e gerek yok.
   */
  skipSms?: boolean;
  /** Web/misafir musterisi icin imzali iptal baglantisi (e-posta butonu + SMS). */
  cancelUrl?: string;
}): Promise<void> {
  const dateStr = formatIstanbulDateTR(params.startTime, {});
  const timeStr = formatIstanbulTimeTR(params.startTime);

  const ics = buildIcsEvent({
    uid: `${params.appointmentId}@appointly`,
    summary: `${params.serviceName} — ${params.businessName}`,
    description: `${params.staffName} ile randevu`,
    location: params.location ?? params.businessName,
    start: params.startTime,
    end: params.endTime,
  });

  const tpl = appointmentConfirmedEmail(
    params.customerName,
    params.businessName,
    params.serviceName,
    params.staffName,
    dateStr,
    timeStr,
    ics,
    params.cancelUrl,
  );

  void sendEmail({
    to: params.customerEmail,
    subject: tpl.subject,
    html: tpl.html,
    attachments: tpl.icsAttachment ? [tpl.icsAttachment] : undefined,
  });

  if (params.customerPhone && !params.skipSms) {
    void sendSMS(
      params.customerPhone,
      appointmentConfirmedSMS(params.businessName, dateStr, timeStr, undefined, params.cancelUrl),
    );
  }
}

export async function notifyAppointmentCancelled(params: {
  recipientUserId: string;
  recipientEmail: string;
  recipientPhone: string | null;
  recipientName: string;
  businessName: string;
  appointmentDate: string;
  reason: string;
}): Promise<void> {
  await notifyAppointmentCancellationContact(params);
}

export async function notifyAppointmentCancellationContact(params: {
  recipientEmail?: string | null;
  recipientPhone?: string | null;
  recipientName: string;
  businessName: string;
  appointmentDate: string;
  reason: string;
  skipSms?: boolean;
}): Promise<void> {
  const tpl = appointmentCancelledEmail(
    params.recipientName,
    params.businessName,
    params.appointmentDate,
    params.reason,
  );

  if (params.recipientEmail) {
    void sendEmail({
      to: params.recipientEmail,
      subject: tpl.subject,
      html: tpl.html,
    });
  }

  if (params.recipientPhone && !params.skipSms) {
    void sendSMS(params.recipientPhone, appointmentCancelledSMS(params.businessName));
  }
}

export function dispatchInAppNotification(input: {
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  data?: Prisma.InputJsonValue;
}): void {
  notificationsService.dispatchAsync(input);
}
