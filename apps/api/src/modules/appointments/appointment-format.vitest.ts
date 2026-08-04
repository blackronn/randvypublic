import { describe, expect, it } from 'vitest';
import { formatAppointment } from './appointments.service.js';

const decimal = (value: number) => ({ toNumber: () => value });

describe('formatAppointment multi-service output', () => {
  it('returns every selected service and the full 80 minute duration', () => {
    const startTime = new Date('2026-07-31T10:00:00.000Z');
    const secondStart = new Date('2026-07-31T11:00:00.000Z');
    const endTime = new Date('2026-07-31T11:20:00.000Z');

    const result = formatAppointment({
      id: 'appointment-1',
      customerId: 'customer-1',
      businessId: 'business-1',
      staffId: 'staff-1',
      serviceId: 'service-60',
      startTime,
      endTime,
      status: 'CONFIRMED',
      notes: null,
      walkInName: null,
      isManual: false,
      cancellationReason: null,
      totalPrice: decimal(800),
      currency: 'TRY',
      createdAt: startTime,
      updatedAt: startTime,
      service: {
        id: 'service-60',
        name: 'Saç Kesimi',
        durationMinutes: 60,
        price: decimal(600),
        maxPrice: null,
        currency: 'TRY',
      },
      services: [
        {
          id: 'line-1',
          serviceId: 'service-60',
          sortOrder: 0,
          durationMinutesSnapshot: 60,
          priceSnapshot: decimal(600),
          maxPriceSnapshot: null,
          currency: 'TRY',
          startTime,
          endTime: secondStart,
          service: {
            id: 'service-60',
            name: 'Saç Kesimi',
            durationMinutes: 60,
            price: decimal(600),
            maxPrice: null,
            currency: 'TRY',
          },
        },
        {
          id: 'line-2',
          serviceId: 'service-20',
          sortOrder: 1,
          durationMinutesSnapshot: 20,
          priceSnapshot: decimal(200),
          maxPriceSnapshot: null,
          currency: 'TRY',
          startTime: secondStart,
          endTime,
          service: {
            id: 'service-20',
            name: 'Sakal',
            durationMinutes: 20,
            price: decimal(200),
            maxPrice: null,
            currency: 'TRY',
          },
        },
      ],
      staff: { id: 'staff-1', firstName: 'Ali', lastName: 'Usta', avatarUrl: null },
      business: { id: 'business-1', name: 'Test Berber', images: [] },
      customer: { id: 'customer-1', firstName: 'Müşteri', lastName: 'Test' },
      review: null,
    } as any);

    expect(result.services.map((service) => [service.name, service.durationMinutes])).toEqual([
      ['Saç Kesimi', 60],
      ['Sakal', 20],
    ]);
    expect(result.totalDurationMinutes).toBe(80);
    expect(result.totalPrice).toBe(800);
  });

  // Isletme kendi musteri listesinden (App'e kayitli olmayan) bir musteri secip
  // manuel randevu olusturdugunda customerId bos kalir; manualCustomer API
  // yanitindan dusmemeli, aksi halde istemci tarafinda musteri adi yerine
  // "Kapidan Musteri" gosterilir.
  it('includes manualCustomer even when the appointment has no linked app user', () => {
    const startTime = new Date('2026-07-31T10:00:00.000Z');
    const endTime = new Date('2026-07-31T11:00:00.000Z');

    const result = formatAppointment({
      id: 'appointment-2',
      customerId: null,
      manualCustomerId: 'manual-customer-1',
      businessId: 'business-1',
      staffId: 'staff-1',
      serviceId: 'service-60',
      startTime,
      endTime,
      status: 'CONFIRMED',
      notes: null,
      walkInName: null,
      isManual: true,
      cancellationReason: null,
      totalPrice: decimal(600),
      currency: 'TRY',
      createdAt: startTime,
      updatedAt: startTime,
      service: {
        id: 'service-60',
        name: 'Saç Kesimi',
        durationMinutes: 60,
        price: decimal(600),
        maxPrice: null,
        currency: 'TRY',
      },
      services: [],
      staff: { id: 'staff-1', firstName: 'Ali', lastName: 'Usta', avatarUrl: null },
      business: { id: 'business-1', name: 'Test Berber', images: [] },
      customer: null,
      manualCustomer: { id: 'manual-customer-1', firstName: 'Zeynep', lastName: 'Kaya', email: null, phone: '+905321112233' },
      review: null,
    } as any);

    expect(result.customer).toBeNull();
    expect(result.manualCustomer).toEqual({
      id: 'manual-customer-1', firstName: 'Zeynep', lastName: 'Kaya', email: null, phone: '+905321112233',
    });
  });
});
