import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  isCancelButtonTemplateEnabled,
  sendAppointmentConfirmationWhatsApp,
} from './whatsapp.service.js';

/**
 * Onay sablonundaki iptal butonu YALNIZCA env anahtari acikken gitmeli;
 * butonsuz sablona buton bileseni gonderilirse Meta mesaji reddeder.
 */
describe('WhatsApp confirmation cancel button', () => {
  const saved = { ...process.env };
  const calls: Array<Record<string, unknown>> = [];
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    calls.length = 0;
    process.env.WHATSAPP_PROVIDER = 'meta';
    process.env.META_WHATSAPP_ACCESS_TOKEN = 'meta-token';
    process.env.META_WHATSAPP_PHONE_NUMBER_ID = '123';
    process.env.META_WHATSAPP_TEMPLATE_APPOINTMENT_CONFIRMATION = 'randvy_randevu_onay';
    delete process.env.META_WHATSAPP_TEMPLATE_APPOINTMENT_CONFIRMATION_CANCEL_BUTTON;
    globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      calls.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return new Response(JSON.stringify({ messages: [{ id: 'wamid.x' }] }), { status: 200 });
    }) as typeof fetch;
  });

  afterEach(() => {
    process.env = { ...saved };
    globalThis.fetch = originalFetch;
  });

  const params = {
    toPhoneE164: '+905551112233',
    customerName: 'Enes',
    businessName: 'Salon',
    staffName: 'Ayşe',
    dateStr: '22 Ağustos Cumartesi',
    timeStr: '14:00',
    serviceName: 'Saç',
    addressText: '',
    mapsUrl: '',
    businessPhone: '+902161112233',
    cancelToken: 'tok.en.value',
  };

  function buttonComponent() {
    const template = calls[0]?.template as { components: Array<{ type: string; parameters: Array<{ text: string }> }> };
    return template.components.find((c) => c.type === 'button');
  }

  it('is disabled by default and sends no button component', async () => {
    expect(isCancelButtonTemplateEnabled()).toBe(false);
    expect(await sendAppointmentConfirmationWhatsApp(params)).toBe(true);
    expect(buttonComponent()).toBeUndefined();
  });

  it('sends the url button with the token suffix when enabled', async () => {
    process.env.META_WHATSAPP_TEMPLATE_APPOINTMENT_CONFIRMATION_CANCEL_BUTTON = 'true';
    expect(await sendAppointmentConfirmationWhatsApp(params)).toBe(true);
    const button = buttonComponent() as Record<string, unknown>;
    expect(button).toMatchObject({ type: 'button', sub_type: 'url', index: '0' });
    expect((button.parameters as Array<{ type: string; text: string }>)[0]).toEqual({ type: 'text', text: 'tok.en.value' });
    // 8 govde parametresi korunur.
    const body = (calls[0]?.template as { components: Array<{ type: string; parameters: unknown[] }> })
      .components.find((c) => c.type === 'body');
    expect(body?.parameters).toHaveLength(8);
  });

  it('sends no button when enabled but no token was given', async () => {
    process.env.META_WHATSAPP_TEMPLATE_APPOINTMENT_CONFIRMATION_CANCEL_BUTTON = 'true';
    await sendAppointmentConfirmationWhatsApp({ ...params, cancelToken: undefined });
    expect(buttonComponent()).toBeUndefined();
  });
});
