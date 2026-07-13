import { describe, expect, it } from 'vitest';
import { normalizeTamiPhone, validateTamiPayment } from './tami-purchase-policy.js';

describe('normalizeTamiPhone', () => {
  it('normalizes common TR phone formats to 905xxxxxxxxx', () => {
    expect(normalizeTamiPhone('0532 399 99 97')).toBe('905323999997');
    expect(normalizeTamiPhone('+90 (532) 399-99-97')).toBe('905323999997');
  });

  it('rejects invalid phone lengths', () => {
    expect(() => normalizeTamiPhone('53239')).toThrow(/telefon/i);
  });
});

describe('validateTamiPayment', () => {
  const expected = {
    expectedOrderId: 'order-1',
    expectedAmountKurus: 150050,
    expectedCurrency: 'TRY',
  } as const;

  it('accepts only successful AUTH responses with matching fields', () => {
    expect(validateTamiPayment({
      verification: {
        status: 'paid',
        externalId: 'order-1',
        amountPaidKurus: 150050,
        currency: 'TRY',
        providerPayload: { status: 'SUCCESS', transactionStatus: 'AUTH' },
      },
      ...expected,
    })).toBe('paid');
  });

  it('rejects mismatched order, amount and currency', () => {
    expect(validateTamiPayment({
      verification: {
        status: 'paid',
        externalId: 'order-2',
        amountPaidKurus: 150050,
        currency: 'TRY',
        providerPayload: { status: 'SUCCESS', transactionStatus: 'AUTH' },
      },
      ...expected,
    })).toBe('failed');

    expect(validateTamiPayment({
      verification: {
        status: 'paid',
        externalId: 'order-1',
        amountPaidKurus: 150000,
        currency: 'TRY',
        providerPayload: { status: 'SUCCESS', transactionStatus: 'AUTH' },
      },
      ...expected,
    })).toBe('failed');

    expect(validateTamiPayment({
      verification: {
        status: 'paid',
        externalId: 'order-1',
        amountPaidKurus: 150050,
        currency: 'USD',
        providerPayload: { status: 'SUCCESS', transactionStatus: 'AUTH' },
      },
      ...expected,
    })).toBe('failed');
  });

  it('rejects reverse, fail and timeout-like states', () => {
    expect(validateTamiPayment({
      verification: {
        status: 'failed',
        externalId: 'order-1',
        amountPaidKurus: 150050,
        currency: 'TRY',
        providerPayload: { status: 'REVERSE', transactionStatus: 'AUTH' },
      },
      ...expected,
    })).toBe('failed');

    expect(validateTamiPayment({
      verification: {
        status: 'failed',
        externalId: 'order-1',
        amountPaidKurus: 150050,
        currency: 'TRY',
        providerPayload: { status: 'FAIL', transactionStatus: 'DECLINE' },
      },
      ...expected,
    })).toBe('failed');

    expect(validateTamiPayment({
      verification: {
        status: 'pending',
        externalId: 'order-1',
        amountPaidKurus: 150050,
        currency: 'TRY',
        providerPayload: { status: 'TIME_OUT' },
      },
      ...expected,
    })).toBe('failed');
  });
});
