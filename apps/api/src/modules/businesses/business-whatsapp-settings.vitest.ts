import { describe, expect, it } from 'vitest';
import { canUseBusinessWhatsApp } from './business-whatsapp-settings.js';

const now = new Date('2026-07-29T12:00:00.000Z');

function business(status: string, endDate = '2026-08-29T12:00:00.000Z') {
  return {
    isActive: true,
    isApproved: true,
    subscription: { status, endDate: new Date(endDate) },
  };
}

describe('canUseBusinessWhatsApp', () => {
  it.each(['TRIALING', 'ACTIVE', 'CANCELLED'])('%s ve süresi devam eden aboneliğe izin verir', (status) => {
    expect(canUseBusinessWhatsApp(business(status), now)).toBe(true);
  });

  it('onaysız işletmeye izin vermez', () => {
    expect(canUseBusinessWhatsApp({ ...business('TRIALING'), isApproved: false }, now)).toBe(false);
  });

  it('aboneliği olmayan veya süresi dolmuş işletmeye izin vermez', () => {
    expect(canUseBusinessWhatsApp({ isActive: true, isApproved: true, subscription: null }, now)).toBe(false);
    expect(canUseBusinessWhatsApp(business('ACTIVE', '2026-07-29T11:59:59.000Z'), now)).toBe(false);
    expect(canUseBusinessWhatsApp(business('EXPIRED'), now)).toBe(false);
  });
});
