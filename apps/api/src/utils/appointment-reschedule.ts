import { prisma } from '@appointly/database';
import { canUseBusinessWhatsApp } from '../modules/businesses/business-whatsapp-settings.js';
import { customerCanReceivePush } from './appointment-confirmation.js';
import { formatIstanbulDateTR, formatIstanbulTimeTR } from './time.js';
import { sendAppointmentRescheduledWhatsApp } from './whatsapp.service.js';

export interface AppointmentRescheduleInput {
  businessId: string;
  businessName: string;
  customerId: string | null;
  customerPhone: string | null;
  customerName: string;
  serviceName: string;
  oldStartTime: Date;
  newStartTime: Date;
  /** İşletmenin takvimden elle oluşturduğu randevularda push olsa da WhatsApp gönder. */
  sendWhatsAppAlongsidePush?: boolean;
}

function formatDate(date: Date): string {
  return formatIstanbulDateTR(date, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

/**
 * İşletme kaynaklı randevu ertelemesini müşteriye bildirir.
 *
 * İptal teslimatıyla (appointment-cancellation.ts) aynı kapılar geçerli:
 * işletmede WhatsApp bildirimi açık + abonelik geçerli olmalı, müşteri
 * telefonu bulunmalı ve aktif push alan uygulama müşterisinde ücretli kanal
 * atlanmalı (uygulama içi bildirim zaten çağıran tarafta gönderiliyor).
 * Misafir ve manuel müşterinin push'u yoktur; onlara ulaşan tek kanal bu.
 */
export async function deliverAppointmentReschedule(
  input: AppointmentRescheduleInput,
): Promise<void> {
  if (!input.customerPhone) return;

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
  if (!whatsappAllowed) return;

  const canPush = await customerCanReceivePush(input.customerId);
  if (canPush && !input.sendWhatsAppAlongsidePush) return;

  await sendAppointmentRescheduledWhatsApp({
    toPhoneE164: input.customerPhone,
    customerName: input.customerName,
    businessName: input.businessName,
    serviceName: input.serviceName,
    oldDateStr: formatDate(input.oldStartTime),
    oldTimeStr: formatIstanbulTimeTR(input.oldStartTime),
    newDateStr: formatDate(input.newStartTime),
    newTimeStr: formatIstanbulTimeTR(input.newStartTime),
  });
}
