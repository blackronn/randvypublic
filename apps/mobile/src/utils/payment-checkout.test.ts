import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveAttemptId, supportsRecurring } from './payment-checkout';

test('supportsRecurring reflects provider capability', () => {
  assert.equal(supportsRecurring({ recurring: false }), false);
  assert.equal(supportsRecurring({ recurring: true }), true);
});

test('resolveAttemptId prefers callback attempt id', () => {
  assert.equal(
    resolveAttemptId({
      callbackUrl: 'randvy://subscription/success?attempt_id=attempt-2&payment_status=paid',
      checkoutAttemptId: 'attempt-1',
    }),
    'attempt-2',
  );
});

test('resolveAttemptId falls back to checkout response id', () => {
  assert.equal(
    resolveAttemptId({
      callbackUrl: 'randvy://subscription/success',
      checkoutAttemptId: 'attempt-1',
    }),
    'attempt-1',
  );
});

test('resolveAttemptId rejects empty ids', () => {
  assert.throws(
    () => resolveAttemptId({ callbackUrl: 'randvy://subscription/success?attempt_id=', checkoutAttemptId: '' }),
    /attempt id/i,
  );
});
