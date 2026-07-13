import { AppError, ErrorCodes } from '../../utils/errors.js';
import type { VerifyResult } from '../../lib/payment/payment.provider.js';

export function normalizeTamiPhone(raw: string | null | undefined): string {
  const digits = String(raw ?? '').replace(/\D/g, '');

  if (digits.length === 10) {
    return `90${digits}`;
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return `9${digits}`;
  }
  if (digits.length === 12 && digits.startsWith('90')) {
    return digits;
  }

  throw new AppError('Tami icin gecerli telefon numarasi gerekli', 422, ErrorCodes.VALIDATION_ERROR);
}

export function validateTamiPayment(input: {
  verification: VerifyResult;
  expectedOrderId: string;
  expectedAmountKurus: number;
  expectedCurrency: string;
}): 'paid' | 'pending' | 'failed' {
  const currency = input.verification.currency.toUpperCase();
  const expectedCurrency = input.expectedCurrency.toUpperCase();
  const rawStatus = String(input.verification.providerPayload?.status ?? '').toUpperCase();

  if (input.verification.status === 'pending') {
    return rawStatus === 'NOT_COMPLETE' ? 'pending' : 'failed';
  }
  if (input.verification.status !== 'paid') return 'failed';
  if (input.verification.externalId !== input.expectedOrderId) return 'failed';
  if (input.verification.amountPaidKurus !== input.expectedAmountKurus) return 'failed';
  if (currency !== expectedCurrency) return 'failed';

  return 'paid';
}
