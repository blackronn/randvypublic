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

export interface WhatsAppReminderParams {
  toPhoneE164: string;
  customerName: string;
  businessName: string;
  dateStr: string;
  timeStr: string;
  businessPhone: string | null;
}

function cleanBaseUrl(url: string): string {
  return url.replace(/\/+$/, '');
}

function normalizeWhatsAppNumber(phone: string): string {
  return phone.replace(/\D/g, '');
}

function getEvolutionConfig():
  | { apiUrl: string; apiKey: string; instanceName: string }
  | null {
  const apiUrl = process.env.EVOLUTION_API_URL?.trim();
  const apiKey = process.env.EVOLUTION_API_KEY?.trim();
  const instanceName = process.env.EVOLUTION_INSTANCE_NAME?.trim();

  if (!apiUrl || !apiKey || !instanceName) return null;
  return { apiUrl: cleanBaseUrl(apiUrl), apiKey, instanceName };
}

export function isWhatsAppConfigured(): boolean {
  return getEvolutionConfig() !== null;
}

async function sendEvolutionTextMessage(
  toPhoneE164: string,
  text: string,
  options: { linkPreview?: boolean } = {},
): Promise<boolean> {
  const config = getEvolutionConfig();
  if (!config) {
    console.log('[whatsapp] Yapilandirilmamis, atlaniyor:', toPhoneE164);
    return false;
  }

  const number = normalizeWhatsAppNumber(toPhoneE164);
  if (!number) {
    console.warn('[whatsapp] Telefon numarasi yok, atlaniyor');
    return false;
  }

  try {
    const res = await fetch(
      `${config.apiUrl}/message/sendText/${encodeURIComponent(config.instanceName)}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: config.apiKey,
        },
        body: JSON.stringify({
          number,
          text,
          linkPreview: options.linkPreview ?? false,
        }),
      },
    );

    if (!res.ok) {
      console.error('[whatsapp] Gonderim reddedildi:', res.status, await res.text());
      return false;
    }

    console.log('[whatsapp] Gonderildi:', number);
    return true;
  } catch (err) {
    console.error('[whatsapp] Gonderim hatasi:', err);
    return false;
  }
}

export async function sendWhatsAppText(
  toPhoneE164: string,
  text: string,
  options: { linkPreview?: boolean } = {},
): Promise<boolean> {
  return sendEvolutionTextMessage(toPhoneE164, text, options);
}

export async function sendVerificationCodeWhatsApp(
  toPhoneE164: string,
  code: string,
): Promise<boolean> {
  return sendEvolutionTextMessage(toPhoneE164, `Randvy dogrulama kodunuz: ${code}`);
}

export async function sendGuestAppointmentVerificationWhatsApp(
  toPhoneE164: string,
  code: string,
): Promise<boolean> {
  return sendEvolutionTextMessage(
    toPhoneE164,
    `Randvy misafir randevu dogrulama kodunuz: ${code}`,
  );
}

export async function sendAppointmentConfirmationWhatsApp(
  params: WhatsAppConfirmationParams,
): Promise<boolean> {
  const parts = [
    `Merhaba ${params.customerName}, randevunuz onaylandi.`,
    `Isletme: ${params.businessName}`,
    `Hizmet: ${params.serviceName}`,
    `Tarih: ${params.dateStr} ${params.timeStr}`,
    params.addressText ? `Adres: ${params.addressText}` : '',
    params.mapsUrl ? `Konum: ${params.mapsUrl}` : '',
    params.businessPhone ? `Isletme telefonu: ${params.businessPhone}` : '',
  ].filter(Boolean);

  return sendEvolutionTextMessage(params.toPhoneE164, parts.join('\n'), { linkPreview: true });
}

export async function sendAppointmentReminderWhatsApp(
  params: WhatsAppReminderParams,
): Promise<boolean> {
  const parts = [
    `Merhaba ${params.customerName}, yarin randevunuz var.`,
    `Isletme: ${params.businessName}`,
    `Tarih: ${params.dateStr} ${params.timeStr}`,
    params.businessPhone ? `Isletme telefonu: ${params.businessPhone}` : '',
  ].filter(Boolean);

  return sendEvolutionTextMessage(params.toPhoneE164, parts.join('\n'));
}

export async function sendTwoHourAppointmentReminderWhatsApp(
  params: WhatsAppReminderParams,
): Promise<boolean> {
  const parts = [
    `Sayin ${params.customerName}, randevunuzu hatirlatiriz.`,
    `${params.businessName} isletmesinde yaklasik 2 saat sonra randevunuz bulunmaktadir.`,
    `Randevu zamani: ${params.dateStr} ${params.timeStr}`,
    params.businessPhone ? `Isletme telefonu: ${params.businessPhone}` : '',
    'Randvy kullandiginiz icin tesekkur ederiz.',
  ].filter(Boolean);

  return sendEvolutionTextMessage(params.toPhoneE164, parts.join('\n'));
}
