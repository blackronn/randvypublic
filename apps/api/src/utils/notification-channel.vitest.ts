import { describe, expect, it, vi, beforeEach } from 'vitest';

// Mock dependencies
vi.mock('@appointly/database', () => ({
  prisma: {
    business: {
      findUnique: vi.fn().mockResolvedValue({
        isActive: true,
        isApproved: true,
        whatsappConfirmationEnabled: true,
        subscription: { status: 'ACTIVE', endDate: new Date(Date.now() + 1000000) },
        address: null,
      }),
    },
    deviceToken: {
      findFirst: vi.fn().mockResolvedValue(null),
    },
  },
}));

const mockNotifyAppointmentConfirmed = vi.fn().mockResolvedValue(undefined);
const mockNotifyAppointmentCancellationContact = vi.fn().mockResolvedValue(undefined);
const mockSendWhatsAppConfirmation = vi.fn().mockResolvedValue(true);
const mockSendWhatsAppCancellation = vi.fn().mockResolvedValue(true);
const mockSendSMS = vi.fn().mockResolvedValue(undefined);

vi.mock('./notify.helpers.js', () => ({
  notifyAppointmentConfirmed: (args: unknown) => mockNotifyAppointmentConfirmed(args),
  notifyAppointmentCancellationContact: (args: unknown) => mockNotifyAppointmentCancellationContact(args),
}));

vi.mock('./whatsapp.service.js', () => ({
  sendAppointmentConfirmationWhatsApp: (args: unknown) => mockSendWhatsAppConfirmation(args),
  sendAppointmentCancellationWhatsApp: (args: unknown) => mockSendWhatsAppCancellation(args),
}));

vi.mock('./sms.service.js', () => ({
  sendSMS: (args: unknown) => mockSendSMS(args),
  appointmentConfirmedSMS: vi.fn().mockReturnValue('sms-text'),
}));

import { deliverAppointmentConfirmation } from './appointment-confirmation.js';
import { deliverAppointmentCancellation } from './appointment-cancellation.js';

describe('Notification Channel Preference Routing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('deliverAppointmentConfirmation', () => {
    it('sends email directly and skips WhatsApp/SMS when notificationChannel is EMAIL', async () => {
      await deliverAppointmentConfirmation({
        businessId: 'biz-1',
        businessName: 'Test Kuaför',
        businessPhone: null,
        customerId: null,
        customerEmail: 'guest@example.com',
        customerPhone: '+905551234567',
        customerName: 'Ahmet',
        serviceName: 'Saç Kesimi',
        staffName: 'Mehmet Usta',
        startTime: new Date('2026-11-05T14:00:00Z'),
        endTime: new Date('2026-11-05T14:30:00Z'),
        appointmentId: 'apt-1',
        notificationChannel: 'EMAIL',
      });

      expect(mockNotifyAppointmentConfirmed).toHaveBeenCalledTimes(1);
      expect(mockNotifyAppointmentConfirmed).toHaveBeenCalledWith(
        expect.objectContaining({
          customerEmail: 'guest@example.com',
          skipSms: true,
        }),
      );
      expect(mockSendWhatsAppConfirmation).not.toHaveBeenCalled();
      expect(mockSendSMS).not.toHaveBeenCalled();
    });

    it('sends WhatsApp when notificationChannel is WHATSAPP', async () => {
      await deliverAppointmentConfirmation({
        businessId: 'biz-1',
        businessName: 'Test Kuaför',
        businessPhone: null,
        customerId: null,
        customerEmail: 'guest@example.com',
        customerPhone: '+905551234567',
        customerName: 'Ahmet',
        serviceName: 'Saç Kesimi',
        staffName: 'Mehmet Usta',
        startTime: new Date('2026-11-05T14:00:00Z'),
        endTime: new Date('2026-11-05T14:30:00Z'),
        appointmentId: 'apt-2',
        notificationChannel: 'WHATSAPP',
      });

      expect(mockSendWhatsAppConfirmation).toHaveBeenCalledTimes(1);
      expect(mockNotifyAppointmentConfirmed).not.toHaveBeenCalled();
    });
  });

  describe('deliverAppointmentCancellation', () => {
    it('sends email directly and skips WhatsApp when notificationChannel is EMAIL', async () => {
      await deliverAppointmentCancellation({
        businessId: 'biz-1',
        businessName: 'Test Kuaför',
        customerId: null,
        customerEmail: 'guest@example.com',
        customerPhone: '+905551234567',
        customerName: 'Ahmet',
        serviceName: 'Saç Kesimi',
        startTime: new Date('2026-11-05T14:00:00Z'),
        cancellationReason: 'Personel rahatsızlandı',
        notificationChannel: 'EMAIL',
      });

      expect(mockNotifyAppointmentCancellationContact).toHaveBeenCalledTimes(1);
      expect(mockNotifyAppointmentCancellationContact).toHaveBeenCalledWith(
        expect.objectContaining({
          recipientEmail: 'guest@example.com',
          reason: 'Personel rahatsızlandı',
          skipSms: true,
        }),
      );
      expect(mockSendWhatsAppCancellation).not.toHaveBeenCalled();
    });

    it('sends WhatsApp when notificationChannel is WHATSAPP', async () => {
      await deliverAppointmentCancellation({
        businessId: 'biz-1',
        businessName: 'Test Kuaför',
        customerId: null,
        customerEmail: 'guest@example.com',
        customerPhone: '+905551234567',
        customerName: 'Ahmet',
        serviceName: 'Saç Kesimi',
        startTime: new Date('2026-11-05T14:00:00Z'),
        cancellationReason: 'Personel rahatsızlandı',
        notificationChannel: 'WHATSAPP',
      });

      expect(mockSendWhatsAppCancellation).toHaveBeenCalledTimes(1);
      expect(mockNotifyAppointmentCancellationContact).not.toHaveBeenCalled();
    });
  });
});
