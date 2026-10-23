import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppointmentStatus } from '@prisma/client';
import { createAppointmentCancelToken } from '../../utils/appointment-cancel-token.js';
import { AppError } from '../../utils/errors.js';
import {
  CANCEL_LINK_NOT_FOUND_MESSAGE,
  DEFAULT_CANCEL_LINK_REASON,
  GuestCancelService,
  evaluateCancelLink,
  type CancelLinkAppointmentRecord,
} from './guest-cancel.service.js';

const SECRET = 'test-secret-at-least-16-chars-long';
const ID = '6f1c2c4e-0b6d-4a4e-9d2c-0b5b3a3f1a11';
const NOW = new Date('2026-08-22T09:00:00.000Z');

function record(overrides: Partial<CancelLinkAppointmentRecord> = {}): CancelLinkAppointmentRecord {
  return {
    id: ID,
    status: AppointmentStatus.CONFIRMED,
    startTime: new Date(NOW.getTime() + 5 * 60 * 60 * 1000),
    business: { name: 'Salon Ece', phone: '+902161112233', slug: 'salon-ece' },
    staff: { firstName: 'Ayşe', lastName: 'Kaya' },
    service: { name: 'Saç Kesimi' },
    services: [{ service: { name: 'Saç Kesimi' } }, { service: { name: 'Fön' } }],
    customer: null,
    manualCustomer: { firstName: 'Enes' },
    walkInName: null,
    ...overrides,
  };
}

function makeService(store: { record: CancelLinkAppointmentRecord | null }) {
  const cancelAppointment = vi.fn(async (_id: string, _reason: string, _label: string) => {
    // Gercek servis durumu DB'de degistirir; sahte de ayni etkiyi yapsin ki
    // ikinci cagri "zaten iptal" gorsun.
    if (store.record) store.record = { ...store.record, status: AppointmentStatus.CANCELLED_BY_CUSTOMER };
  });
  const service = new GuestCancelService({
    findAppointment: async (id) => (store.record && store.record.id === id ? store.record : null),
    cancelAppointment,
    now: () => NOW,
  });
  return { service, cancelAppointment };
}

describe('evaluateCancelLink', () => {
  it('ok when active and >= 2h before start', () => {
    const r = evaluateCancelLink({ status: AppointmentStatus.PENDING, startTime: new Date(NOW.getTime() + 120 * 60_000) }, NOW);
    expect(r).toEqual({ canCancel: true, reason: 'ok', minutesUntilStart: 120, minHours: 2 });
  });
  it('too_late under 2h', () => {
    const r = evaluateCancelLink({ status: AppointmentStatus.CONFIRMED, startTime: new Date(NOW.getTime() + 119 * 60_000) }, NOW);
    expect(r.canCancel).toBe(false);
    expect(r.reason).toBe('too_late');
    expect(r.minHours).toBe(2);
  });
  it('respects custom business cancellationMinHours (e.g. 4h)', () => {
    const active = {
      status: AppointmentStatus.CONFIRMED,
      startTime: new Date(NOW.getTime() + 180 * 60_000), // 3 hours later
      business: { cancellationMinHours: 4 },
    };
    const r = evaluateCancelLink(active, NOW);
    expect(r.canCancel).toBe(false);
    expect(r.reason).toBe('too_late');
    expect(r.minHours).toBe(4);
  });
  it('past when start is behind', () => {
    const r = evaluateCancelLink({ status: AppointmentStatus.CONFIRMED, startTime: new Date(NOW.getTime() - 60_000) }, NOW);
    expect(r.reason).toBe('past');
    expect(r.minutesUntilStart).toBeLessThan(0);
  });
  it('already_cancelled / not_cancellable by status regardless of time', () => {
    const future = new Date(NOW.getTime() + 10 * 60 * 60_000);
    expect(evaluateCancelLink({ status: AppointmentStatus.CANCELLED_BY_BUSINESS, startTime: future }, NOW).reason).toBe('already_cancelled');
    expect(evaluateCancelLink({ status: AppointmentStatus.CANCELLED_BY_CUSTOMER, startTime: future }, NOW).reason).toBe('already_cancelled');
    expect(evaluateCancelLink({ status: AppointmentStatus.COMPLETED, startTime: future }, NOW).reason).toBe('not_cancellable');
    expect(evaluateCancelLink({ status: AppointmentStatus.NO_SHOW, startTime: future }, NOW).reason).toBe('not_cancellable');
  });
});

describe('GuestCancelService', () => {
  const originalSecret = process.env.JWT_SECRET;
  beforeEach(() => { process.env.JWT_SECRET = SECRET; });
  afterEach(() => { process.env.JWT_SECRET = originalSecret; });

  const tokenFor = (r: CancelLinkAppointmentRecord) => createAppointmentCancelToken(r.id, r.startTime);

  it('GET returns a minimal summary without surname/phone/email', async () => {
    const store = { record: record() };
    const { service } = makeService(store);
    const state = await service.getState(tokenFor(store.record));
    expect(state.canCancel).toBe(true);
    expect(state.reason).toBe('ok');
    expect(state.minutesUntilStart).toBe(300);
    expect(state.appointment).toEqual({
      businessName: 'Salon Ece',
      businessPhone: '+902161112233',
      businessSlug: 'salon-ece',
      serviceNames: ['Saç Kesimi', 'Fön'],
      staffName: 'Ayşe Kaya',
      startTime: store.record.startTime.toISOString(),
      customerFirstName: 'Enes',
    });
    expect(JSON.stringify(state)).not.toContain('lastName');
  });

  it('GET: invalid token and unknown appointment both yield the same generic 404', async () => {
    const store = { record: record() };
    const { service } = makeService(store);
    await expect(service.getState('not-a-token')).rejects.toMatchObject({ statusCode: 404, message: CANCEL_LINK_NOT_FOUND_MESSAGE });
    const orphan = createAppointmentCancelToken('00000000-0000-4000-8000-000000000000', store.record.startTime);
    await expect(service.getState(orphan)).rejects.toMatchObject({ statusCode: 404, message: CANCEL_LINK_NOT_FOUND_MESSAGE });
  });

  it('GET: too_late / past / already_cancelled branches', async () => {
    const tooLate = { record: record({ startTime: new Date(NOW.getTime() + 90 * 60_000) }) };
    expect((await makeService(tooLate).service.getState(tokenFor(tooLate.record))).reason).toBe('too_late');

    const past = { record: record({ startTime: new Date(NOW.getTime() - 30 * 60_000) }) };
    expect((await makeService(past).service.getState(tokenFor(past.record))).reason).toBe('past');

    const cancelled = { record: record({ status: AppointmentStatus.CANCELLED_BY_BUSINESS }) };
    expect((await makeService(cancelled).service.getState(tokenFor(cancelled.record))).reason).toBe('already_cancelled');
  });

  it('POST cancels with the default reason and is idempotent on a second call', async () => {
    const store = { record: record() };
    const { service, cancelAppointment } = makeService(store);
    const token = tokenFor(store.record);

    const first = await service.cancel(token, '   ');
    expect(cancelAppointment).toHaveBeenCalledWith(ID, DEFAULT_CANCEL_LINK_REASON, 'Enes');
    expect(first.reason).toBe('already_cancelled');
    expect(first.canCancel).toBe(false);
    expect(first.cancelledByThisRequest).toBe(true);

    const second = await service.cancel(token, 'tekrar');
    expect(cancelAppointment).toHaveBeenCalledTimes(1);
    expect(second.reason).toBe('already_cancelled');
    // Idempotent yanit: iptali bu istek yapmadi, web "zaten iptal" gostermeli.
    expect(second.cancelledByThisRequest).toBe(false);
  });

  it('POST enforces the 2-hour rule server-side with 409 too_late even when the token is valid', async () => {
    const store = { record: record({ startTime: new Date(NOW.getTime() + 60 * 60_000) }) };
    const { service, cancelAppointment } = makeService(store);
    const err = await service.cancel(tokenFor(store.record), 'geç kaldım').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AppError);
    expect(err).toMatchObject({ statusCode: 409, details: { reason: 'too_late' } });
    expect(cancelAppointment).not.toHaveBeenCalled();
  });

  it('POST rejects a completed appointment with 409 not_cancellable', async () => {
    const store = { record: record({ status: AppointmentStatus.COMPLETED }) };
    const { service } = makeService(store);
    await expect(service.cancel(tokenFor(store.record), undefined)).rejects.toMatchObject({
      statusCode: 409,
      details: { reason: 'not_cancellable' },
    });
  });
});
