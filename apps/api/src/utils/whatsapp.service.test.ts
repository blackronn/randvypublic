import assert from 'node:assert/strict';
import {
  isWhatsAppConfigured,
  sendAppointmentCancellationWhatsApp,
  sendAppointmentConfirmationWhatsApp,
  sendTwoHourAppointmentReminderWhatsApp,
  sendVerificationCodeWhatsApp,
} from './whatsapp.service.js';

(async () => {
  delete process.env.EVOLUTION_API_URL;
  delete process.env.EVOLUTION_API_KEY;
  delete process.env.EVOLUTION_INSTANCE_NAME;
  delete process.env.WHATSAPP_PROVIDER;
  delete process.env.WAHA_API_URL;
  delete process.env.WAHA_API_KEY;
  delete process.env.WAHA_SESSION;
  delete process.env.META_WHATSAPP_ACCESS_TOKEN;
  delete process.env.META_WHATSAPP_PHONE_NUMBER_ID;
  delete process.env.META_WHATSAPP_API_VERSION;
  delete process.env.META_WHATSAPP_TEMPLATE_AUTHENTICATION;
  delete process.env.META_WHATSAPP_TEMPLATE_APPOINTMENT_CANCELLATION;
  delete process.env.META_WHATSAPP_TEMPLATE_APPOINTMENT_CONFIRMATION;
  delete process.env.META_WHATSAPP_TEMPLATE_APPOINTMENT_TWO_HOUR_REMINDER;

  assert.equal(isWhatsAppConfigured(), false, 'Evolution env yokken false olmali');

  const ok = await sendAppointmentConfirmationWhatsApp({
    toPhoneE164: '+905551112233', customerName: 'Test', businessName: 'Salon',
    staffName: 'Ahmet Usta',
    dateStr: '12 Temmuz Cumartesi', timeStr: '14:30', serviceName: 'Saç Kesimi',
    addressText: 'Örnek Sk, Kadıköy, İstanbul', mapsUrl: 'https://maps.google.com/?q=41,29',
    businessPhone: '+902161112233',
  });
  assert.equal(ok, false, 'uykuda ag denemesi yapmadan false');

  process.env.EVOLUTION_API_URL = 'https://evo.example.test';
  process.env.EVOLUTION_API_KEY = 'test-key';
  process.env.EVOLUTION_INSTANCE_NAME = 'main';

  const calls: Array<{ url: string; init: RequestInit }> = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return new Response(JSON.stringify({ status: 'PENDING' }), { status: 200 });
  }) as typeof fetch;

  try {
    assert.equal(isWhatsAppConfigured(), true, 'Evolution env varken true olmali');
    const sent = await sendVerificationCodeWhatsApp('+90 (555) 111 22 33', '123456');
    assert.equal(sent, true);
    assert.equal(calls.length, 1);
    assert.equal(calls[0]?.url, 'https://evo.example.test/message/sendText/main');
    assert.equal((calls[0]?.init.headers as Record<string, string>).apikey, 'test-key');
    assert.deepEqual(JSON.parse(String(calls[0]?.init.body)), {
      number: '905551112233',
      text: 'Randvy dogrulama kodunuz: 123456',
      linkPreview: false,
    });

    calls.length = 0;
    const confirmationSent = await sendAppointmentConfirmationWhatsApp({
      toPhoneE164: '+905551112233',
      customerName: 'Test',
      businessName: 'Salon',
      staffName: 'Ahmet Usta',
      dateStr: '12 Temmuz Cumartesi',
      timeStr: '14:30',
      serviceName: 'Sac Kesimi',
      addressText: 'Ornek Sk, Kadikoy, Istanbul',
      mapsUrl: '',
      businessPhone: '+902161112233',
      latitude: 41,
      longitude: 29,
    });
    assert.equal(confirmationSent, true);
    assert.equal(calls.length, 2);
    assert.equal(calls[0]?.url, 'https://evo.example.test/message/sendLocation/main');
    assert.deepEqual(JSON.parse(String(calls[0]?.init.body)), {
      number: '905551112233',
      name: 'Salon',
      address: 'Ornek Sk, Kadikoy, Istanbul',
      latitude: 41,
      longitude: 29,
    });
    assert.equal(calls[1]?.url, 'https://evo.example.test/message/sendText/main');
    const confirmationBody = JSON.parse(String(calls[1]?.init.body));
    assert.equal(confirmationBody.linkPreview, false);
    assert.equal(String(confirmationBody.text).includes('https://maps.google.com'), false);
  } finally {
    globalThis.fetch = originalFetch;
  }

  delete process.env.EVOLUTION_API_URL;
  delete process.env.EVOLUTION_API_KEY;
  delete process.env.EVOLUTION_INSTANCE_NAME;
  process.env.WHATSAPP_PROVIDER = 'waha';
  process.env.WAHA_API_URL = 'https://waha.example.test/';
  process.env.WAHA_API_KEY = 'waha-key';
  process.env.WAHA_SESSION = 'default';

  const wahaCalls: Array<{ url: string; init: RequestInit }> = [];
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    wahaCalls.push({ url: String(url), init: init ?? {} });
    if (String(url).includes('/api/contacts/check-exists')) {
      return new Response(JSON.stringify({
        numberExists: true,
        chatId: '24465427243013@lid',
      }), { status: 200 });
    }
    return new Response(JSON.stringify({ id: 'message-id' }), { status: 200 });
  }) as typeof fetch;

  try {
    assert.equal(isWhatsAppConfigured(), true, 'WAHA env varken true olmali');
    const sent = await sendVerificationCodeWhatsApp('+90 (555) 111 22 33', '654321');
    assert.equal(sent, true);
    assert.equal(wahaCalls.length, 2);
    assert.equal(wahaCalls[0]?.url, 'https://waha.example.test/api/contacts/check-exists?phone=905551112233&session=default');
    assert.equal(wahaCalls[1]?.url, 'https://waha.example.test/api/sendText');
    assert.equal((wahaCalls[1]?.init.headers as Record<string, string>)['X-Api-Key'], 'waha-key');
    assert.deepEqual(JSON.parse(String(wahaCalls[1]?.init.body)), {
      session: 'default',
      chatId: '24465427243013@lid',
      text: 'Randvy dogrulama kodunuz: 654321',
    });

    wahaCalls.length = 0;
    const confirmationSent = await sendAppointmentConfirmationWhatsApp({
      toPhoneE164: '+905551112233',
      customerName: 'Test',
      businessName: 'Salon',
      staffName: 'Ahmet Usta',
      dateStr: '12 Temmuz Cumartesi',
      timeStr: '14:30',
      serviceName: 'Sac Kesimi',
      addressText: 'Ornek Sk, Kadikoy, Istanbul',
      mapsUrl: '',
      businessPhone: '+902161112233',
      latitude: 41,
      longitude: 29,
    });
    assert.equal(confirmationSent, true);
    assert.equal(wahaCalls.length, 4);
    assert.equal(wahaCalls[0]?.url, 'https://waha.example.test/api/contacts/check-exists?phone=905551112233&session=default');
    assert.equal(wahaCalls[1]?.url, 'https://waha.example.test/api/sendLocation');
    assert.deepEqual(JSON.parse(String(wahaCalls[1]?.init.body)), {
      session: 'default',
      chatId: '24465427243013@lid',
      latitude: 41,
      longitude: 29,
      title: 'Salon',
    });
    assert.equal(wahaCalls[2]?.url, 'https://waha.example.test/api/contacts/check-exists?phone=905551112233&session=default');
    assert.equal(wahaCalls[3]?.url, 'https://waha.example.test/api/sendText');
  } finally {
    globalThis.fetch = originalFetch;
  }

  delete process.env.WHATSAPP_PROVIDER;
  delete process.env.EVOLUTION_API_URL;
  delete process.env.EVOLUTION_API_KEY;
  delete process.env.EVOLUTION_INSTANCE_NAME;
  process.env.WAHA_API_URL = 'https://waha.example.test/';
  process.env.WAHA_API_KEY = 'waha-key';
  process.env.WAHA_SESSION = 'default';
  wahaCalls.length = 0;
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    wahaCalls.push({ url: String(url), init: init ?? {} });
    if (String(url).includes('/api/contacts/check-exists')) {
      return new Response(JSON.stringify({
        numberExists: true,
        chatId: '24465427243013@lid',
      }), { status: 200 });
    }
    return new Response(JSON.stringify({ id: 'message-id' }), { status: 200 });
  }) as typeof fetch;

  try {
    assert.equal(isWhatsAppConfigured(), true, 'WAHA env varsa provider env olmadan da true olmali');
    const sent = await sendVerificationCodeWhatsApp('+90 (555) 111 22 33', '222333');
    assert.equal(sent, true);
    assert.equal(wahaCalls[1]?.url, 'https://waha.example.test/api/sendText');
  } finally {
    globalThis.fetch = originalFetch;
  }

  process.env.WHATSAPP_PROVIDER = 'meta';
  process.env.WAHA_API_URL = 'https://waha.example.test/';
  process.env.WAHA_API_KEY = 'waha-key';
  process.env.WAHA_SESSION = 'default';
  assert.equal(isWhatsAppConfigured(), false, 'Meta acikca secildiyse WAHA ayarlari kullanilmamali');

  delete process.env.WAHA_API_URL;
  delete process.env.WAHA_API_KEY;
  delete process.env.WAHA_SESSION;
  process.env.WHATSAPP_PROVIDER = 'meta';
  process.env.META_WHATSAPP_ACCESS_TOKEN = 'meta-token';
  process.env.META_WHATSAPP_PHONE_NUMBER_ID = '1190504270813563';
  process.env.META_WHATSAPP_API_VERSION = 'v25.0';
  process.env.META_WHATSAPP_TEMPLATE_LANGUAGE = 'tr';
  process.env.META_WHATSAPP_TEMPLATE_AUTHENTICATION = 'randvy_dogrulama_kodu';
  process.env.META_WHATSAPP_TEMPLATE_APPOINTMENT_CANCELLATION = 'randvy_randevu_iptal_edildi';
  process.env.META_WHATSAPP_TEMPLATE_APPOINTMENT_CONFIRMATION = 'randvy_randevu_onaylandi';
  process.env.META_WHATSAPP_TEMPLATE_APPOINTMENT_TWO_HOUR_REMINDER = 'randvy_iki_saat_hatirlatma';

  const metaCalls: Array<{ url: string; init: RequestInit }> = [];
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    metaCalls.push({ url: String(url), init: init ?? {} });
    return new Response(JSON.stringify({ messages: [{ id: 'wamid.test' }] }), { status: 200 });
  }) as typeof fetch;

  try {
    assert.equal(isWhatsAppConfigured(), true, 'Meta env ayarlariyla provider hazir olmali');
    const sent = await sendVerificationCodeWhatsApp('+90 (555) 111 22 33', '333444');
    assert.equal(sent, true);
    assert.equal(
      metaCalls[0]?.url,
      'https://graph.facebook.com/v25.0/1190504270813563/messages',
    );
    assert.equal(
      (metaCalls[0]?.init.headers as Record<string, string>).Authorization,
      'Bearer meta-token',
    );
    const body = JSON.parse(String(metaCalls[0]?.init.body));
    assert.equal(body.to, '905551112233');
    assert.equal(body.type, 'template');
    assert.equal(body.template.name, 'randvy_dogrulama_kodu');
    assert.equal(body.template.language.code, 'tr');
    assert.equal(body.template.components[0].parameters[0].text, '333444');

    const confirmed = await sendAppointmentConfirmationWhatsApp({
      toPhoneE164: '+905551112233',
      customerName: 'Ayse',
      businessName: 'Moda Salon',
      staffName: 'Mehmet Usta',
      serviceName: 'Sac Kesimi',
      dateStr: '23 Temmuz 2026',
      timeStr: '14:30',
      addressText: 'Moda Caddesi, Kadikoy, Istanbul',
      businessPhone: '+902161112233',
      mapsUrl: 'https://maps.google.com/?q=40.9903,29.0290',
      latitude: 40.9903,
      longitude: 29.0290,
    });
    assert.equal(confirmed, true);
    const confirmedBody = JSON.parse(String(metaCalls[1]?.init.body));
    assert.equal(confirmedBody.template.name, 'randvy_randevu_onaylandi');
    assert.deepEqual(confirmedBody.template.components[0], {
      type: 'header',
      parameters: [
        {
          type: 'location',
          location: {
            latitude: 40.9903,
            longitude: 29.0290,
            name: 'Moda Salon',
            address: 'Moda Caddesi, Kadikoy, Istanbul',
          },
        },
      ],
    });
    assert.deepEqual(
      confirmedBody.template.components[1].parameters.map((parameter: { text: string }) => parameter.text),
      [
        'Ayse',
        'Moda Salon',
        'Sac Kesimi',
        'Mehmet Usta',
        '23 Temmuz 2026',
        '14:30',
        'https://maps.google.com/?q=40.9903,29.0290',
        '+902161112233',
      ],
    );

    const cancelled = await sendAppointmentCancellationWhatsApp({
      toPhoneE164: '+905551112233',
      customerName: 'Ayse',
      businessName: 'Moda Salon',
      serviceName: 'Sac Kesimi',
      dateStr: '23 Temmuz 2026 Perşembe',
      timeStr: '14:30',
      cancellationReason: 'İşletmenin programında oluşan değişiklik',
    });
    assert.equal(cancelled, true);
    const cancelledBody = JSON.parse(String(metaCalls[2]?.init.body));
    assert.equal(cancelledBody.template.name, 'randvy_randevu_iptal_edildi');
    assert.deepEqual(
      cancelledBody.template.components[0].parameters.map((parameter: { text: string }) => parameter.text),
      [
        'Ayse',
        'Moda Salon',
        'Sac Kesimi',
        '23 Temmuz 2026 Perşembe',
        '14:30',
        'İşletmenin programında oluşan değişiklik',
      ],
    );

    const reminded = await sendTwoHourAppointmentReminderWhatsApp({
      toPhoneE164: '+905551112233',
      customerName: 'Ayse',
      businessName: 'Moda Salon',
      serviceName: 'Sac Kesimi',
      dateStr: '23 Temmuz 2026',
      timeStr: '14:30',
      businessPhone: '+902161112233',
    });
    assert.equal(reminded, true);
    const reminderBody = JSON.parse(String(metaCalls[3]?.init.body));
    assert.equal(reminderBody.template.name, 'randvy_iki_saat_hatirlatma');
    assert.deepEqual(
      reminderBody.template.components[0].parameters.map((parameter: { text: string }) => parameter.text),
      ['Ayse', 'Moda Salon', 'Sac Kesimi', '14:30'],
    );

  } finally {
    globalThis.fetch = originalFetch;
  }

  console.log('PASS whatsapp.service providers');
})();
