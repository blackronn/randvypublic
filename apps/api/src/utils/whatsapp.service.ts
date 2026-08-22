export interface WhatsAppConfirmationParams {
  toPhoneE164: string;
  customerName: string;
  businessName: string;
  staffName: string;
  dateStr: string;
  timeStr: string;
  serviceName: string;
  addressText: string;
  mapsUrl: string;
  businessPhone: string;
  latitude?: number;
  longitude?: number;
  /**
   * Misafir iptal baglantisi token'i. Sablonun URL butonuna son ek olarak
   * gider (https://randvy.com/randevu-iptal/{{1}}). Yalnizca
   * isCancelButtonTemplateEnabled() acikken gonderilir; bkz. o fonksiyon.
   */
  cancelToken?: string;
}

/**
 * Onay sablonunda iptal butonu var mi?
 *
 * NEDEN ayri bir anahtar: Meta, sablonda OLMAYAN bir buton bileseni
 * gonderilirse mesaji tumuyle REDDEDER → onay mesajlari kesilir. Eski sablon
 * (randvy_randevu_onaylandi) butonsuz; yeni sablon (randvy_randevu_onay)
 * butonlu. Kullanici Meta onayindan sonra sablon adini ve bu anahtari
 * BIRLIKTE acar. Varsayilan KAPALI.
 */
export function isCancelButtonTemplateEnabled(): boolean {
  const raw = process.env.META_WHATSAPP_TEMPLATE_APPOINTMENT_CONFIRMATION_CANCEL_BUTTON?.trim().toLowerCase();
  return raw === 'true' || raw === '1';
}

export interface WhatsAppReminderParams {
  toPhoneE164: string;
  customerName: string;
  businessName: string;
  serviceName: string;
  dateStr: string;
  timeStr: string;
  businessPhone: string | null;
}

export interface WhatsAppCancellationParams {
  toPhoneE164: string;
  customerName: string;
  businessName: string;
  serviceName: string;
  dateStr: string;
  timeStr: string;
  cancellationReason: string;
}

export interface WhatsAppRescheduleParams {
  toPhoneE164: string;
  customerName: string;
  businessName: string;
  serviceName: string;
  oldDateStr: string;
  oldTimeStr: string;
  newDateStr: string;
  newTimeStr: string;
}

function cleanBaseUrl(url: string): string {
  return url.replace(/\/+$/, '');
}

function normalizeWhatsAppNumber(phone: string): string {
  return phone.replace(/\D/g, '');
}

function maskWhatsAppNumber(phone: string): string {
  const number = normalizeWhatsAppNumber(phone);
  return number.length > 4 ? `${'*'.repeat(number.length - 4)}${number.slice(-4)}` : '****';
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

type WhatsAppProvider = 'meta' | 'evolution' | 'waha';

function getMetaConfig():
  | { accessToken: string; phoneNumberId: string; apiVersion: string; language: string }
  | null {
  const accessToken = process.env.META_WHATSAPP_ACCESS_TOKEN?.trim();
  const phoneNumberId = process.env.META_WHATSAPP_PHONE_NUMBER_ID?.trim();
  const apiVersion = process.env.META_WHATSAPP_API_VERSION?.trim() || 'v25.0';
  const language = process.env.META_WHATSAPP_TEMPLATE_LANGUAGE?.trim() || 'tr';

  if (!accessToken || !phoneNumberId) return null;
  return { accessToken, phoneNumberId, apiVersion, language };
}

function getWhatsAppProvider(): WhatsAppProvider {
  const provider = process.env.WHATSAPP_PROVIDER?.trim().toLowerCase();
  if (provider === 'meta' || provider === 'waha' || provider === 'evolution') {
    return provider;
  }
  if (getMetaConfig()) return 'meta';
  if (getWahaConfig()) return 'waha';
  return 'evolution';
}

export function isWhatsAppConfigured(): boolean {
  const provider = getWhatsAppProvider();
  if (provider === 'meta') return getMetaConfig() !== null;
  if (provider === 'waha') return getWahaConfig() !== null;
  return getEvolutionConfig() !== null;
}

type MetaTemplateParameter = {
  type: 'text';
  text: string;
};

type MetaLocationParameter = {
  type: 'location';
  location: {
    latitude: number;
    longitude: number;
    name: string;
    address: string;
  };
};

async function sendMetaPayload(payload: Record<string, unknown>): Promise<boolean> {
  const config = getMetaConfig();
  if (!config) {
    console.log('[meta-whatsapp] Yapilandirilmamis, mesaj atlandi');
    return false;
  }

  try {
    const res = await fetch(
      `https://graph.facebook.com/${encodeURIComponent(config.apiVersion)}/${encodeURIComponent(config.phoneNumberId)}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ messaging_product: 'whatsapp', ...payload }),
      },
    );

    if (!res.ok) {
      // Yalnizca HTTP kodu yazilinca "400" hangi hata bilinmiyordu (sablon yok mu,
      // onaysiz mi, parametre sayisi mi). Meta'nin hata kodu ve mesaji loglanir;
      // alici numara loglanmaz.
      let detail = '';
      try {
        const body = await res.json() as { error?: { code?: number; message?: string; error_data?: { details?: string } } };
        detail = [body.error?.code, body.error?.message, body.error?.error_data?.details]
          .filter(Boolean)
          .join(' | ');
      } catch {
        // Govde JSON degilse kodla yetin.
      }
      console.error('[meta-whatsapp] Gonderim reddedildi:', res.status, detail || '(detay yok)', 'sablon:', String(payload.template && (payload.template as { name?: string }).name) || '-');
      return false;
    }

    const data = await res.json() as { messages?: Array<{ id?: string }> };
    console.log('[meta-whatsapp] Meta kabul etti:', data.messages?.[0]?.id ?? 'id-yok');
    return true;
  } catch (err) {
    console.error('[meta-whatsapp] Gonderim hatasi:', err);
    return false;
  }
}

async function sendMetaTextMessage(toPhoneE164: string, text: string): Promise<boolean> {
  const number = normalizeWhatsAppNumber(toPhoneE164);
  if (!number) return false;
  return sendMetaPayload({
    recipient_type: 'individual',
    to: number,
    type: 'text',
    text: { preview_url: false, body: text },
  });
}

async function sendMetaTemplateMessage(
  toPhoneE164: string,
  templateName: string | undefined,
  bodyValues: string[],
  options: {
    authenticationCode?: string;
    headerLocation?: MetaLocationParameter['location'];
    /** Dinamik URL butonunun {{1}} son eki (Meta yalnizca son eki alir). */
    urlButtonSuffix?: string;
  } = {},
): Promise<boolean> {
  const config = getMetaConfig();
  const number = normalizeWhatsAppNumber(toPhoneE164);
  const normalizedTemplateName = templateName?.trim();
  if (!config || !number || !normalizedTemplateName) {
    console.error('[meta-whatsapp] Template veya Meta ayari eksik:', normalizedTemplateName ?? 'template-yok');
    return false;
  }

  const parameters: MetaTemplateParameter[] = bodyValues.map((text) => ({
    type: 'text',
    text: text || '-',
  }));
  const components: Array<Record<string, unknown>> = parameters.length
    ? [{ type: 'body', parameters }]
    : [];

  if (options.headerLocation) {
    components.unshift({
      type: 'header',
      parameters: [{ type: 'location', location: options.headerLocation } satisfies MetaLocationParameter],
    });
  }

  // Her iki kullanim da sablondaki TEK dinamik URL butonu (index 0) icindir:
  // dogrulama sablonunda "kodu kopyala", onay sablonunda "randevuyu iptal et".
  const urlButtonText = options.authenticationCode ?? options.urlButtonSuffix;
  if (urlButtonText) {
    components.push({
      type: 'button',
      sub_type: 'url',
      index: '0',
      parameters: [{ type: 'text', text: urlButtonText }],
    });
  }

  return sendMetaPayload({
    recipient_type: 'individual',
    to: number,
    type: 'template',
    template: {
      name: normalizedTemplateName,
      language: { code: config.language },
      components,
    },
  });
}

async function sendEvolutionTextMessage(
  toPhoneE164: string,
  text: string,
  options: { linkPreview?: boolean } = {},
): Promise<boolean> {
  const config = getEvolutionConfig();
  if (!config) {
    console.log('[whatsapp] Yapilandirilmamis, atlaniyor');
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
      console.error('[whatsapp] Gonderim reddedildi:', res.status);
      return false;
    }

    console.log('[whatsapp] Gonderildi:', maskWhatsAppNumber(number));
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
    console.log('[whatsapp] Yapilandirilmamis, konum atlaniyor');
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
      console.error('[whatsapp] Konum gonderimi reddedildi:', res.status);
      return false;
    }

    console.log('[whatsapp] Konum gonderildi:', maskWhatsAppNumber(number));
    return true;
  } catch (err) {
    console.error('[whatsapp] Konum gonderim hatasi:', err);
    return false;
  }
}

async function sendWahaTextMessage(toPhoneE164: string, text: string): Promise<boolean> {
  const config = getWahaConfig();
  if (!config) {
    console.log('[whatsapp] WAHA yapilandirilmamis, atlaniyor');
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
      console.warn('[whatsapp] WAHA numara bulunamadi, atlaniyor:', maskWhatsAppNumber(number));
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
      console.error('[whatsapp] WAHA gonderim reddedildi:', res.status);
      return false;
    }

    console.log('[whatsapp] WAHA gonderildi:', maskWhatsAppNumber(number));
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
    console.log('[whatsapp] WAHA yapilandirilmamis, konum atlaniyor');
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
      console.warn('[whatsapp] WAHA konum icin numara bulunamadi, atlaniyor:', maskWhatsAppNumber(number));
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
      console.error('[whatsapp] WAHA konum gonderimi reddedildi:', res.status);
      return false;
    }

    console.log('[whatsapp] WAHA konum gonderildi:', maskWhatsAppNumber(number));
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
      console.error('[whatsapp] WAHA numara kontrolu reddedildi:', res.status);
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
  if (provider === 'meta') {
    // Yalnizca kullanicinin son 24 saatte yazdigi destek oturumlarinda
    // serbest metin gonderilmelidir. Proaktif bildirimler asagidaki
    // semantik fonksiyonlarda onayli template kullanir.
    return sendMetaTextMessage(toPhoneE164, text);
  }
  if (provider === 'waha') {
    return sendWahaTextMessage(toPhoneE164, text);
  }
  return sendEvolutionTextMessage(toPhoneE164, text, options);
}

export async function sendVerificationCodeWhatsApp(
  toPhoneE164: string,
  code: string,
): Promise<boolean> {
  if (getWhatsAppProvider() === 'meta') {
    return sendMetaTemplateMessage(
      toPhoneE164,
      process.env.META_WHATSAPP_TEMPLATE_AUTHENTICATION,
      [code],
      { authenticationCode: code },
    );
  }
  return sendWhatsAppText(toPhoneE164, `Randvy dogrulama kodunuz: ${code}`);
}

export async function sendGuestAppointmentVerificationWhatsApp(
  toPhoneE164: string,
  code: string,
): Promise<boolean> {
  if (getWhatsAppProvider() === 'meta') {
    return sendMetaTemplateMessage(
      toPhoneE164,
      process.env.META_WHATSAPP_TEMPLATE_AUTHENTICATION,
      [code],
      { authenticationCode: code },
    );
  }
  return sendWhatsAppText(
    toPhoneE164,
    `Randvy misafir randevu dogrulama kodunuz: ${code}`,
  );
}

export async function sendAppointmentConfirmationWhatsApp(
  params: WhatsAppConfirmationParams,
): Promise<boolean> {
  if (getWhatsAppProvider() === 'meta') {
    const options: Parameters<typeof sendMetaTemplateMessage>[3] = {};
    if (typeof params.latitude === 'number' && typeof params.longitude === 'number') {
      options.headerLocation = {
        latitude: params.latitude,
        longitude: params.longitude,
        name: params.businessName,
        address: params.addressText || params.businessName,
      };
    }
    // Buton yalnizca butonlu sablon aktifken; aksi halde Meta mesaji reddeder.
    if (params.cancelToken && isCancelButtonTemplateEnabled()) {
      options.urlButtonSuffix = params.cancelToken;
    }
    return sendMetaTemplateMessage(
      params.toPhoneE164,
      process.env.META_WHATSAPP_TEMPLATE_APPOINTMENT_CONFIRMATION,
      [
        params.customerName,
        params.businessName,
        params.serviceName,
        params.staffName,
        params.dateStr,
        params.timeStr,
        params.mapsUrl,
        params.businessPhone,
      ],
      options,
    );
  }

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
    `Personel: ${params.staffName}`,
    `Tarih: ${params.dateStr} ${params.timeStr}`,
    params.addressText ? `Adres: ${params.addressText}` : '',
    params.businessPhone ? `Isletme telefonu: ${params.businessPhone}` : '',
  ].filter(Boolean);

  const textOk = await sendWhatsAppText(params.toPhoneE164, parts.join('\n'));
  return locationOk && textOk;
}

export async function sendAppointmentCancellationWhatsApp(
  params: WhatsAppCancellationParams,
): Promise<boolean> {
  if (getWhatsAppProvider() === 'meta') {
    return sendMetaTemplateMessage(
      params.toPhoneE164,
      process.env.META_WHATSAPP_TEMPLATE_APPOINTMENT_CANCELLATION,
      [
        params.customerName,
        params.businessName,
        params.serviceName,
        params.dateStr,
        params.timeStr,
        params.cancellationReason,
      ],
    );
  }

  return sendWhatsAppText(
    params.toPhoneE164,
    [
      `Merhaba ${params.customerName}, ${params.businessName} işletmesindeki ${params.serviceName} randevunuz işletme tarafından iptal edildi.`,
      `Randevu tarihi: ${params.dateStr}, saat ${params.timeStr}.`,
      `İptal nedeni: ${params.cancellationReason}.`,
      'Yeni randevunuzu Randvy üzerinden oluşturabilirsiniz.',
    ].join('\n\n'),
  );
}

export async function sendAppointmentRescheduledWhatsApp(
  params: WhatsAppRescheduleParams,
): Promise<boolean> {
  if (getWhatsAppProvider() === 'meta') {
    return sendMetaTemplateMessage(
      params.toPhoneE164,
      process.env.META_WHATSAPP_TEMPLATE_APPOINTMENT_RESCHEDULED,
      [
        params.customerName,
        params.businessName,
        params.serviceName,
        params.oldDateStr,
        params.oldTimeStr,
        params.newDateStr,
        params.newTimeStr,
      ],
    );
  }

  return sendWhatsAppText(
    params.toPhoneE164,
    [
      `Merhaba ${params.customerName}, ${params.businessName} işletmesindeki ${params.serviceName} randevunuz işletme tarafından ertelendi.`,
      `Önceki randevu: ${params.oldDateStr}, saat ${params.oldTimeStr}.`,
      `Yeni randevu: ${params.newDateStr}, saat ${params.newTimeStr}.`,
      // Meta'daki onayli sablonla ayni cumle — iki kanal farkli konusmasin.
      'Yeni saat size uygun değilse randevunuzu işletmeyi arayarak iptal edebilirsiniz.',
    ].join('\n\n'),
  );
}

export async function sendTwoHourAppointmentReminderWhatsApp(
  params: WhatsAppReminderParams,
): Promise<boolean> {
  if (getWhatsAppProvider() === 'meta') {
    return sendMetaTemplateMessage(
      params.toPhoneE164,
      process.env.META_WHATSAPP_TEMPLATE_APPOINTMENT_TWO_HOUR_REMINDER,
      [
        params.customerName,
        params.businessName,
        params.serviceName,
        params.timeStr,
      ],
    );
  }

  const parts = [
    `Sayin ${params.customerName}, randevunuzu hatirlatiriz.`,
    `${params.businessName} isletmesindeki ${params.serviceName} randevunuz bugun saat ${params.timeStr}.`,
    'Randvy kullandiginiz icin tesekkur ederiz.',
  ].filter(Boolean);

  return sendWhatsAppText(params.toPhoneE164, parts.join('\n'));
}
