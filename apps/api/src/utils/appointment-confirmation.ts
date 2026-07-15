import { prisma } from '@appointly/database';
import { sendAppointmentConfirmationWhatsApp } from './whatsapp.service.js';
import { notifyAppointmentConfirmed } from './notify.helpers.js';
import { sendSMS, appointmentConfirmedSMS } from './sms.service.js';
import { formatIstanbulDateTR, formatIstanbulTimeTR } from './time.js';

/**
 * "Güvenli C" teslim kararı: WhatsApp kabul edilirse yalnızca WhatsApp; aksi
 * halde (uykuda / false / exception) yedek kanal. Saf + enjekte edilebilir → test edilir.
 */
export async function confirmationChannel(
  trySendWhatsApp: () => Promise<boolean>,
  sendFallback: () => Promise<void> | void,
): Promise<'whatsapp' | 'fallback'> {
  let ok = false;
  try {
    ok = await trySendWhatsApp();
  } catch {
    ok = false;
  }
  if (ok) return 'whatsapp';
  await sendFallback();
  return 'fallback';
}

export interface AppointmentConfirmationInput {
  businessId: string;
  businessName: string;
  businessPhone: string | null;
  customerId: string | null;   // misafir randevuda null
  customerEmail: string | null;
  customerPhone: string | null;
  customerName: string;
  serviceName: string;
  staffName: string;
  startTime: Date;
  endTime: Date;
  appointmentId: string;
}

/**
 * Randevu onayını "Güvenli C" ile teslim eder:
 *  - WhatsApp aktif + kabul → yalnızca WhatsApp
 *  - değilse: hesap müşterisi (customerId + email) → e-posta + .ics + SMS (notifyAppointmentConfirmed)
 *             misafir / e-postasız → SMS (mevcut davranış)
 * In-app bildirim çağıranın sorumluluğundadır (bu fonksiyon in-app üretmez).
 */
export async function deliverAppointmentConfirmation(
  input: AppointmentConfirmationInput,
): Promise<void> {
  const dateStr = formatIstanbulDateTR(input.startTime, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  const timeStr = formatIstanbulTimeTR(input.startTime);

  const address = await prisma.businessAddress.findUnique({
    where: { businessId: input.businessId },
  });
  const addressText = address
    ? [address.street, address.district, address.city].filter(Boolean).join(', ')
    : '';
  const mapsUrl = address
    ? `https://maps.google.com/?q=${address.latitude},${address.longitude}`
    : '';

  const trySendWhatsApp = async (): Promise<boolean> => {
    if (!input.customerPhone) return false;
    return sendAppointmentConfirmationWhatsApp({
      toPhoneE164: input.customerPhone,
      customerName: input.customerName,
      businessName: input.businessName,
      dateStr,
      timeStr,
      serviceName: input.serviceName,
      addressText,
      mapsUrl,
      businessPhone: input.businessPhone ?? '',
      latitude: address?.latitude,
      longitude: address?.longitude,
    });
  };

  const sendFallback = async (): Promise<void> => {
    if (input.customerId && input.customerEmail) {
      await notifyAppointmentConfirmed({
        customerId: input.customerId,
        customerEmail: input.customerEmail,
        customerPhone: input.customerPhone,
        customerName: input.customerName,
        businessName: input.businessName,
        serviceName: input.serviceName,
        staffName: input.staffName,
        startTime: input.startTime,
        endTime: input.endTime,
        appointmentId: input.appointmentId,
      });
    } else if (input.customerPhone) {
      await sendSMS(
        input.customerPhone,
        appointmentConfirmedSMS(input.businessName, dateStr, timeStr, input.serviceName),
      );
    }
  };

  await confirmationChannel(trySendWhatsApp, sendFallback);
}
