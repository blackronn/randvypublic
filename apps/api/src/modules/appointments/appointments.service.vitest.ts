import { describe, expect, it } from 'vitest';
import { CustomerNameSource } from '@prisma/client';
import {
  GUEST_OTP_WHATSAPP_DELAY_MS,
  assertCustomerBookingAllowed,
  resolveBusinessAppointmentImage,
  shouldRefreshGuestCustomerName,
  shouldAutoConfirmAppointment,
  appointmentsService,
} from './appointments.service.js';

describe('booking write working-hour guard', () => {
  it('rejects a booking when business is closed despite personal hours being open', () => {
    const start = new Date('2026-11-27T10:00:00Z');
    const end = new Date('2026-11-27T10:30:00Z');
    const closedBusiness = { openTime: '09:00', closeTime: '21:00', isClosed: true };
    const openStaff = { openTime: '09:00', closeTime: '18:00', isClosed: false };
    expect(() => (appointmentsService as any).validateWorkingHours(start, end, openStaff, closedBusiness)).toThrow();
  });
});

describe('appointment auto-confirm policy', () => {
  it('auto-confirms when the assigned staff enabled auto-confirm', () => {
    expect(shouldAutoConfirmAppointment({
      assignedStaffAutoConfirm: true,
    })).toBe(true);
  });

  it('keeps the appointment pending when the assigned staff setting is disabled', () => {
    expect(shouldAutoConfirmAppointment({
      assignedStaffAutoConfirm: false,
    })).toBe(false);

    expect(shouldAutoConfirmAppointment({})).toBe(false);
  });
});

describe('appointment business image fallback', () => {
  it('uses avatar, cover, then first gallery image for appointment cards', () => {
    expect(resolveBusinessAppointmentImage({
      avatarUrl: 'https://cdn.randvy.com/avatar.jpg',
      coverUrl: 'https://cdn.randvy.com/cover.jpg',
      images: [{ url: 'https://cdn.randvy.com/gallery.jpg' }],
    })).toBe('https://cdn.randvy.com/avatar.jpg');

    expect(resolveBusinessAppointmentImage({
      avatarUrl: null,
      coverUrl: 'https://cdn.randvy.com/cover.jpg',
      images: [{ url: 'https://cdn.randvy.com/gallery.jpg' }],
    })).toBe('https://cdn.randvy.com/cover.jpg');

    expect(resolveBusinessAppointmentImage({
      avatarUrl: null,
      coverUrl: null,
      images: [{ url: 'https://cdn.randvy.com/gallery.jpg' }],
    })).toBe('https://cdn.randvy.com/gallery.jpg');
  });
});

describe('guest appointment OTP policy', () => {
  it('waits 5 seconds before sending the WhatsApp OTP', () => {
    expect(GUEST_OTP_WHATSAPP_DELAY_MS).toBe(5_000);
  });
});

describe('guest customer name priority', () => {
  it('refreshes a name that itself came from the web', () => {
    expect(shouldRefreshGuestCustomerName({ nameSource: CustomerNameSource.WEB })).toBe(true);
  });

  it('preserves a name the business corrected by hand', () => {
    expect(shouldRefreshGuestCustomerName({ nameSource: CustomerNameSource.MANUAL })).toBe(false);
  });

  it('preserves a name imported from the phone book', () => {
    expect(shouldRefreshGuestCustomerName({ nameSource: CustomerNameSource.CONTACT })).toBe(false);
  });

  // Şartnamedeki örnekler.
  it('keeps "Ahmet Yılmaz" from the phone book when the web booking says "Mehmet"', () => {
    // Rehberden eklenen müşteri CONTACT ile kaydedilir.
    expect(shouldRefreshGuestCustomerName({ nameSource: CustomerNameSource.CONTACT })).toBe(false);
  });

  it('keeps the corrected "Mehmet Y." when the same web name arrives again', () => {
    // İlk web randevusu WEB olarak açar, işletme düzeltince MANUAL'e yükselir.
    expect(shouldRefreshGuestCustomerName({ nameSource: CustomerNameSource.WEB })).toBe(true);
    expect(shouldRefreshGuestCustomerName({ nameSource: CustomerNameSource.MANUAL })).toBe(false);
  });
});

describe('business customer blocking policy', () => {
  it('allows customers without an active block', () => {
    expect(() => assertCustomerBookingAllowed(null)).not.toThrow();
    expect(() => assertCustomerBookingAllowed({ isBlocked: false })).not.toThrow();
  });

  it('rejects online booking for a blocked customer', () => {
    expect(() => assertCustomerBookingAllowed({ isBlocked: true })).toThrowError(
      'Bu işletmeden online randevu alamazsınız',
    );
  });
});
