import { prisma } from '@appointly/database';
import { canUseBusinessWhatsApp } from '../modules/businesses/business-whatsapp-settings.js';
import { confirmationChannel, customerCanReceivePush } from './appointment-confirmation.js';
import { notifyAppointmentCancellationContact } from './notify.helpers.js';
import { formatIstanbulDateTR, formatIstanbulTimeTR } from './time.js';
import { sendAppointmentCancellationWhatsApp } from './whatsapp.service.js';

export interface AppointmentCancellationInput {
  businessId: string;
  businessName: string;
  customerId: string | null;
  customerEmail: string | null;
  customerPhone: string | null;
  customerName: string;
  serviceName: string;
  startTime: Date;
  cancellationReason: string;
  /** İşletmenin takvimden elle oluşturduğu randevularda push olsa da WhatsApp gönder. */
  sendWhatsAppAlongsidePush?: boolean;
  /** Müşterinin doğrulandığı ve tercih ettiği kanal ('WHATSAPP' | 'EMAIL') */
  notificationChannel?: string | null;
}

/**
 * İşletme kaynaklı randevu iptalini tek ücretli kanaldan teslim eder.
 * Aktif push alan uygulama müşterisinde WhatsApp/SMS atlanır; misafir ve web
 * müşterisinde onaylı Meta şablonu, başarısız olursa e-posta/SMS yedeği kullanılır.
 */
export async function deliverAppointmentCancellation(
  input: AppointmentCancellationInput,
): Promise<void> {
  const businessSettings = await prisma.business.findUnique({
    where: { id: input.businessId },
    select: {
      isActive: true,
      isApproved: true,
      whatsappConfirmationEnabled: true,
      subscription: { select: { status: true, endDate: true } },
    },
  });
  const whatsappAllowed = !!businessSettings
    && businessSettings.whatsappConfirmationEnabled
    && canUseBusinessWhatsApp(businessSettings);
  const canPush = await customerCanReceivePush(input.customerId);
  const dateStr = formatIstanbulDateTR(input.startTime, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const timeStr = formatIstanbulTimeTR(input.startTime);

  // Müşteri e-posta doğrulamasıyla randevu aldıysa, iptal/ret bildirimi de doğrudan e-postasına gider.
  if (input.notificationChannel === 'EMAIL' && input.customerEmail) {
    await notifyAppointmentCancellationContact({
      recipientEmail: input.customerEmail,
      recipientPhone: input.customerPhone,
      recipientName: input.customerName,
      businessName: input.businessName,
      appointmentDate: `${dateStr} ${timeStr}`,
      reason: input.cancellationReason,
      skipSms: true,
    });
    return;
  }

  await confirmationChannel(
    async () => {
      if (!whatsappAllowed || !input.customerPhone) return false;
      if (canPush && !input.sendWhatsAppAlongsidePush) return false;
      return sendAppointmentCancellationWhatsApp({
        toPhoneE164: input.customerPhone,
        customerName: input.customerName,
        businessName: input.businessName,
        serviceName: input.serviceName,
        dateStr,
        timeStr,
        cancellationReason: input.cancellationReason,
      });
    },
    () => notifyAppointmentCancellationContact({
      recipientEmail: input.customerEmail,
      recipientPhone: input.customerPhone,
      recipientName: input.customerName,
      businessName: input.businessName,
      appointmentDate: `${dateStr} ${timeStr}`,
      reason: input.cancellationReason,
      skipSms: canPush && !input.sendWhatsAppAlongsidePush,
    }),
  );
}
