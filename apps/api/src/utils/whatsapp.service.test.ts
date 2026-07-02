import assert from 'node:assert/strict';
import { isWhatsAppConfigured, sendAppointmentConfirmationWhatsApp } from './whatsapp.service.js';

(async () => {
  delete process.env.WHATSAPP_API_URL;
  delete process.env.WHATSAPP_TOKEN;
  delete process.env.WHATSAPP_PHONE_NUMBER_ID;

  assert.equal(isWhatsAppConfigured(), false, 'env yokken false olmalı');

  const ok = await sendAppointmentConfirmationWhatsApp({
    toPhoneE164: '+905551112233', customerName: 'Test', businessName: 'Salon',
    dateStr: '12 Temmuz Cumartesi', timeStr: '14:30', serviceName: 'Saç Kesimi',
    addressText: 'Örnek Sk, Kadıköy, İstanbul', mapsUrl: 'https://maps.google.com/?q=41,29',
    businessPhone: '+902161112233',
  });
  assert.equal(ok, false, 'uykuda → ağ denemesi yapmadan false');
  console.log('PASS whatsapp.service unconfigured → false');
})();
