import { prisma } from '@appointly/database';
import { sendAppointmentConfirmationWhatsApp } from './whatsapp.service.js';
import { notifyAppointmentConfirmed } from './notify.helpers.js';
import { sendSMS, appointmentConfirmedSMS } from './sms.service.js';
import { formatIstanbulDateTR, formatIstanbulTimeTR } from './time.js';
import { canUseBusinessWhatsApp } from '../modules/businesses/business-whatsapp-settings.js';
import { createAppointmentCancelToken } from './appointment-cancel-token.js';
import { getTrustedWebBaseUrl } from './public-url.js';

/**
 * Misafir/web musterisine giden onay kanallarina konacak iptal baglantisi.
 * Token uretimi JWT_SECRET'a bagli; eksikse onay mesaji yine gitsin diye
 * null doner (baglantisiz onay > hic onay yok).
 */
export function buildAppointmentCancelLink(
  appointmentId: string,
  startTime: Date,
): { token: string; url: string } | null {
  try {
    const token = createAppointmentCancelToken(appointmentId, startTime);
    return { token, url: `${getTrustedWebBaseUrl()}/randevu-iptal/${token}` };
  } catch {
    return null;
  }
}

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

/**
 * Kullanıcı uygulamadan push alabiliyor mu? (aktif cihaz token'ı var mı)
 *
 * Bildirim stratejisi: uygulamada oturum açmış ve push alabilen kullanıcıya
 * ayrıca WhatsApp GÖNDERİLMEZ — hem ücretli hem de aynı olay için ikinci
 * bildirim spam etkisi yaratır. Uygulama içi bildirim + push zaten
 * `createNotification` tarafından gönderiliyor.
 */
export async function customerCanReceivePush(customerId: string | null): Promise<boolean> {
  if (!customerId) return false;
  try {
    const token = await prisma.deviceToken.findFirst({
      where: { userId: customerId, isActive: true },
      select: { id: true },
    });
    return !!token;
  } catch {
    // Sorgu patlarsa WhatsApp'ı engelleme — bildirimsiz kalmaktansa gönder.
    return false;
  }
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
  suppressPaidCustomerChannels?: boolean;
  /** Manuel işletme randevularında push'a ek olarak WhatsApp da gönder. */
  sendWhatsAppAlongsidePush?: boolean;
  /** Müşterinin doğrulandığı ve tercih ettiği kanal ('WHATSAPP' | 'EMAIL') */
  notificationChannel?: string | null;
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

  const businessSettings = await prisma.business.findUnique({
    where: { id: input.businessId },
    select: {
      isActive: true,
      isApproved: true,
      whatsappConfirmationEnabled: true,
      subscription: { select: { status: true, endDate: true } },
      address: true,
    },
  });
  const address = businessSettings?.address ?? null;
  const whatsappAllowed = !!businessSettings
    && businessSettings.whatsappConfirmationEnabled
    && canUseBusinessWhatsApp(businessSettings);
  const addressText = address
    ? [address.street, address.district, address.city].filter(Boolean).join(', ')
    : '';
  const mapsUrl = address
    ? `https://maps.google.com/?q=${address.latitude},${address.longitude}`
    : '';

  // Uygulama kullanıcısı push alabiliyorsa WhatsApp atlanır (maliyet + çift bildirim).
  // E-posta yedeği korunur: ücretsiz, .ics takvim dosyası taşıyor ve kalıcı kayıt sağlıyor.
  const canPush = await customerCanReceivePush(input.customerId);

  // Iptal baglantisi HER ZAMAN uretilir (JWT_SECRET varsa). Neden canPush'a
  // bagli degil: butonlu WhatsApp sablonu (META_..._CANCEL_BUTTON=true) dinamik
  // URL butonunu ZORUNLU parametre sayar; manuel/takvimden eklenen randevuda
  // (sendWhatsAppAlongsidePush) push alabilen musteriye de WhatsApp gider ve
  // token yoksa Meta mesaji "eksik buton parametresi" ile reddeder. Bayrak
  // kapaliyken token'i whatsapp.service zaten kullanmaz.
  // Push alabilen kullanici uygulamadan iptal ettigi icin e-posta/SMS metnine
  // URL yalnizca push'suz (misafir/web) musteride konur.
  const cancelLink = buildAppointmentCancelLink(input.appointmentId, input.startTime);
  const fallbackCancelUrl = canPush ? undefined : cancelLink?.url;

  // Müşteri kod doğrulamasında e-posta kanalını tercih ettiyse (WhatsApp ulaşmadıysa),
  // bildirimler de doğrudan e-postasına iletilir, WhatsApp/SMS denenmez.
  if (input.notificationChannel === 'EMAIL' && input.customerEmail) {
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
      skipSms: true,
      cancelUrl: fallbackCancelUrl,
    });
    return;
  }

  // Atlama nedeni LOGLANIR: WhatsApp gitmeyince log tamamen sessiz kaliyordu ve
  // "sablon mu, abonelik mi, push mu" sorusu ancak tahminle cevaplaniyordu.
  // Telefon numarasi yazilmaz; yalnizca randevu kimligi ve neden.
  const skip = (reason: string): false => {
    console.log(`[whatsapp-onay] atlandi (${reason}) randevu=${input.appointmentId}`);
    return false;
  };

  const trySendWhatsApp = async (): Promise<boolean> => {
    if (!whatsappAllowed) return skip('isletmede whatsapp kapali ya da abonelik gecersiz');
    if (input.suppressPaidCustomerChannels) return skip('ucretli kanallar bastirilmis');
    if (canPush && !input.sendWhatsAppAlongsidePush) return skip('musteri push aliyor, uygulama bildirimi gitti');
    if (!input.customerPhone) return skip('musteri telefonu yok');
    return sendAppointmentConfirmationWhatsApp({
      toPhoneE164: input.customerPhone,
      customerName: input.customerName,
      businessName: input.businessName,
      staffName: input.staffName,
      dateStr,
      timeStr,
      serviceName: input.serviceName,
      addressText,
      mapsUrl,
      businessPhone: input.businessPhone ?? '',
      latitude: address?.latitude ?? undefined,
      longitude: address?.longitude ?? undefined,
      cancelToken: cancelLink?.token,
    });
  };

  const sendFallback = async (): Promise<void> => {
    if (input.customerEmail) {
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
        // Push alabilen veya mobil uygulamadan gelen kullanıcıya ücretli SMS gönderme
        skipSms: canPush || input.suppressPaidCustomerChannels || !whatsappAllowed,
        cancelUrl: fallbackCancelUrl,
      });
    } else if (
      whatsappAllowed
      && input.customerPhone
      && !canPush
      && !input.suppressPaidCustomerChannels
    ) {
      await sendSMS(
        input.customerPhone,
        appointmentConfirmedSMS(input.businessName, dateStr, timeStr, input.serviceName, fallbackCancelUrl),
      );
    }
  };

  await confirmationChannel(trySendWhatsApp, sendFallback);
}
