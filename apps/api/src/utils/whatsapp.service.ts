/**
 * WhatsApp bildirim katmanı — UYKUDA: env yapılandırılmamışsa hiç ağ denemesi
 * yapmadan false döner (sms.service / push.service deseni). Sağlayıcı-bağımsız:
 * gönderim bu dosyada kapsüllenir; sağlayıcı değişirse yalnızca fetch gövdesi değişir.
 * Varsayılan gövde Meta WhatsApp Cloud API şablon-mesaj formatındadır.
 */
export interface WhatsAppConfirmationParams {
  toPhoneE164: string;
  customerName: string;
  businessName: string;
  dateStr: string;
  timeStr: string;
  serviceName: string;
  addressText: string;
  mapsUrl: string;
  businessPhone: string;
}

export function isWhatsAppConfigured(): boolean {
  return Boolean(
    process.env.WHATSAPP_API_URL &&
      process.env.WHATSAPP_TOKEN &&
      process.env.WHATSAPP_PHONE_NUMBER_ID,
  );
}

export async function sendAppointmentConfirmationWhatsApp(
  params: WhatsAppConfirmationParams,
): Promise<boolean> {
  if (!isWhatsAppConfigured()) {
    console.log('[whatsapp] Yapılandırılmamış, atlanıyor:', params.toPhoneE164);
    return false;
  }

  const templateName = process.env.WHATSAPP_TEMPLATE_APPT_CONFIRMED ?? 'appointment_confirmed_tr';
  const lang = process.env.WHATSAPP_LANG ?? 'tr';

  const orderedParams = [
    params.customerName,
    params.businessName,
    params.dateStr,
    params.timeStr,
    params.serviceName,
    params.addressText,
    params.mapsUrl,
    params.businessPhone,
  ];

  const body = {
    messaging_product: 'whatsapp',
    to: params.toPhoneE164.replace(/^\+/, ''),
    type: 'template',
    template: {
      name: templateName,
      language: { code: lang },
      components: [
        { type: 'body', parameters: orderedParams.map((text) => ({ type: 'text', text })) },
      ],
    },
  };

  try {
    const res = await fetch(
      `${process.env.WHATSAPP_API_URL}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      },
    );
    if (!res.ok) {
      console.error('[whatsapp] Gönderim reddedildi:', res.status, await res.text());
      return false;
    }
    console.log('[whatsapp] Gönderildi:', params.toPhoneE164);
    return true;
  } catch (err) {
    console.error('[whatsapp] Gönderim hatası:', err);
    return false;
  }
}
