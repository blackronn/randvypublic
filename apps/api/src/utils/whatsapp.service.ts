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
  latitude?: number;
  longitude?: number;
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

function getWahaConfig():
  | { apiUrl: string; apiKey: string; session: string }
  | null {
  const apiUrl = process.env.WAHA_API_URL?.trim();
  const apiKey = process.env.WAHA_API_KEY?.trim();
  const session = process.env.WAHA_SESSION?.trim() || 'default';

  if (!apiUrl || !apiKey || !session) return null;
  return { apiUrl: cleanBaseUrl(apiUrl), apiKey, session };
}

function getWhatsAppProvider(): 'evolution' | 'waha' {
  const provider = process.env.WHATSAPP_PROVIDER?.trim().toLowerCase();
  if (provider === 'waha') return provider;
  if ((!provider || provider === 'meta') && getWahaConfig()) return 'waha';
  return 'evolution';
}

export function isWhatsAppConfigured(): boolean {
  const provider = getWhatsAppProvider();
  if (provider === 'waha') return getWahaConfig() !== null;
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

async function sendEvolutionLocationMessage(params: {
  toPhoneE164: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
}): Promise<boolean> {
  const config = getEvolutionConfig();
  if (!config) {
    console.log('[whatsapp] Yapilandirilmamis, konum atlaniyor:', params.toPhoneE164);
    return false;
  }

  const number = normalizeWhatsAppNumber(params.toPhoneE164);
  if (!number) {
    console.warn('[whatsapp] Konum icin telefon numarasi yok, atlaniyor');
    return false;
  }

  try {
    const res = await fetch(
      `${config.apiUrl}/message/sendLocation/${encodeURIComponent(config.instanceName)}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: config.apiKey,
        },
        body: JSON.stringify({
          number,
          name: params.name,
          address: params.address,
          latitude: params.latitude,
          longitude: params.longitude,
        }),
      },
    );

    if (!res.ok) {
      console.error('[whatsapp] Konum gonderimi reddedildi:', res.status, await res.text());
      return false;
    }

    console.log('[whatsapp] Konum gonderildi:', number);
    return true;
  } catch (err) {
    console.error('[whatsapp] Konum gonderim hatasi:', err);
    return false;
  }
}

async function sendWahaTextMessage(toPhoneE164: string, text: string): Promise<boolean> {
  const config = getWahaConfig();
  if (!config) {
    console.log('[whatsapp] WAHA yapilandirilmamis, atlaniyor:', toPhoneE164);
    return false;
  }

  const number = normalizeWhatsAppNumber(toPhoneE164);
  if (!number) {
    console.warn('[whatsapp] WAHA telefon numarasi yok, atlaniyor');
    return false;
  }

  try {
    const chatId = await resolveWahaChatId(config, number);
    if (!chatId) {
      console.warn('[whatsapp] WAHA numara bulunamadi, atlaniyor:', number);
      return false;
    }

    const res = await fetch(`${config.apiUrl}/api/sendText`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Api-Key': config.apiKey,
      },
      body: JSON.stringify({
        session: config.session,
        chatId,
        text,
      }),
    });

    if (!res.ok) {
      console.error('[whatsapp] WAHA gonderim reddedildi:', res.status, await res.text());
      return false;
    }

    console.log('[whatsapp] WAHA gonderildi:', number);
    return true;
  } catch (err) {
    console.error('[whatsapp] WAHA gonderim hatasi:', err);
    return false;
  }
}

async function sendWahaLocationMessage(params: {
  toPhoneE164: string;
  name: string;
  latitude: number;
  longitude: number;
}): Promise<boolean> {
  const config = getWahaConfig();
  if (!config) {
    console.log('[whatsapp] WAHA yapilandirilmamis, konum atlaniyor:', params.toPhoneE164);
    return false;
  }

  const number = normalizeWhatsAppNumber(params.toPhoneE164);
  if (!number) {
    console.warn('[whatsapp] WAHA konum icin telefon numarasi yok, atlaniyor');
    return false;
  }

  try {
    const chatId = await resolveWahaChatId(config, number);
    if (!chatId) {
      console.warn('[whatsapp] WAHA konum icin numara bulunamadi, atlaniyor:', number);
      return false;
    }

    const res = await fetch(`${config.apiUrl}/api/sendLocation`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Api-Key': config.apiKey,
      },
      body: JSON.stringify({
        session: config.session,
        chatId,
        latitude: params.latitude,
        longitude: params.longitude,
        title: params.name,
      }),
    });

    if (!res.ok) {
      console.error('[whatsapp] WAHA konum gonderimi reddedildi:', res.status, await res.text());
      return false;
    }

    console.log('[whatsapp] WAHA konum gonderildi:', number);
    return true;
  } catch (err) {
    console.error('[whatsapp] WAHA konum gonderim hatasi:', err);
    return false;
  }
}

async function resolveWahaChatId(
  config: { apiUrl: string; apiKey: string; session: string },
  number: string,
): Promise<string | null> {
  try {
    const params = new URLSearchParams({ phone: number, session: config.session });
    const res = await fetch(`${config.apiUrl}/api/contacts/check-exists?${params.toString()}`, {
      headers: { 'X-Api-Key': config.apiKey },
    });

    if (!res.ok) {
      console.error('[whatsapp] WAHA numara kontrolu reddedildi:', res.status, await res.text());
      return `${number}@c.us`;
    }

    const data = await res.json() as { numberExists?: boolean; chatId?: string };
    if (data.numberExists === false) return null;
    return data.chatId || `${number}@c.us`;
  } catch (err) {
    console.error('[whatsapp] WAHA numara kontrol hatasi:', err);
    return `${number}@c.us`;
  }
}

export async function sendWhatsAppText(
  toPhoneE164: string,
  text: string,
  options: { linkPreview?: boolean } = {},
): Promise<boolean> {
  const provider = getWhatsAppProvider();
  if (provider === 'waha') {
    return sendWahaTextMessage(toPhoneE164, text);
  }
  return sendEvolutionTextMessage(toPhoneE164, text, options);
}

export async function sendVerificationCodeWhatsApp(
  toPhoneE164: string,
  code: string,
): Promise<boolean> {
  return sendWhatsAppText(toPhoneE164, `Randvy dogrulama kodunuz: ${code}`);
}

export async function sendGuestAppointmentVerificationWhatsApp(
  toPhoneE164: string,
  code: string,
): Promise<boolean> {
  return sendWhatsAppText(
    toPhoneE164,
    `Randvy misafir randevu dogrulama kodunuz: ${code}`,
  );
}

export async function sendAppointmentConfirmationWhatsApp(
  params: WhatsAppConfirmationParams,
): Promise<boolean> {
  let locationOk = true;
  if (
    typeof params.latitude === 'number' &&
    typeof params.longitude === 'number' &&
    params.addressText
  ) {
    locationOk = getWhatsAppProvider() === 'waha'
      ? await sendWahaLocationMessage({
          toPhoneE164: params.toPhoneE164,
          name: params.businessName,
          latitude: params.latitude,
          longitude: params.longitude,
        })
      : await sendEvolutionLocationMessage({
          toPhoneE164: params.toPhoneE164,
          name: params.businessName,
          address: params.addressText,
          latitude: params.latitude,
          longitude: params.longitude,
        });
  }

  const parts = [
    `Merhaba ${params.customerName}, randevunuz onaylandi.`,
    `Isletme: ${params.businessName}`,
    `Hizmet: ${params.serviceName}`,
    `Tarih: ${params.dateStr} ${params.timeStr}`,
    params.addressText ? `Adres: ${params.addressText}` : '',
    params.businessPhone ? `Isletme telefonu: ${params.businessPhone}` : '',
  ].filter(Boolean);

  const textOk = await sendWhatsAppText(params.toPhoneE164, parts.join('\n'));
  return locationOk && textOk;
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

  return sendWhatsAppText(params.toPhoneE164, parts.join('\n'));
}

export async function sendTwoHourAppointmentReminderWhatsApp(
  params: WhatsAppReminderParams,
): Promise<boolean> {
  const parts = [
    `Sayin ${params.customerName}, randevunuzu hatirlatiriz.`,
    `${params.businessName} isletmesinde randevunuz bulunmaktadir, hatirlatiriz.`,
    'Randvy kullandiginiz icin tesekkur ederiz.',
  ].filter(Boolean);

  return sendWhatsAppText(params.toPhoneE164, parts.join('\n'));
}
