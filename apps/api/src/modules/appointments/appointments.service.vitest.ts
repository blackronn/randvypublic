import { describe, expect, it } from 'vitest';
import { resolveBusinessAppointmentImage, shouldAutoConfirmAppointment } from './appointments.service.js';

describe('appointment auto-confirm policy', () => {
  it('auto-confirms only when the assigned staff enabled auto-confirm', () => {
    expect(shouldAutoConfirmAppointment({
      assignedStaffAutoConfirm: true,
    })).toBe(true);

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
