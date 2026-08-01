import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addCalendarMonths,
  canPurchaseSubscription,
  planMonthsForKey,
  resolveCheckoutMetadata,
} from './subscription-policy';

const now = new Date('2026-07-09T12:00:00.000Z');

test('blocks active and cancelled paid periods with more than three days remaining', () => {
  for (const status of ['ACTIVE', 'CANCELLED']) {
    assert.equal(
      canPurchaseSubscription(
        { status, endDate: new Date('2026-07-13T12:00:01.000Z') },
        now,
      ),
      false,
    );
  }
});

test('allows purchase at exactly three days remaining or after expiry', () => {
  assert.equal(
    canPurchaseSubscription(
      { status: 'ACTIVE', endDate: new Date('2026-07-12T12:00:00.000Z') },
      now,
    ),
    true,
  );
  assert.equal(
    canPurchaseSubscription(
      { status: 'EXPIRED', endDate: new Date('2027-01-01T00:00:00.000Z') },
      now,
    ),
    true,
  );
});

test('allows near-expiry renewal only through the current billing source', () => {
  const subscription = {
    status: 'ACTIVE',
    endDate: new Date('2026-07-12T12:00:00.000Z'),
    source: 'APPLE',
  };
  assert.equal(canPurchaseSubscription(subscription, now, 'APPLE'), true);
  assert.equal(canPurchaseSubscription(subscription, now, 'IYZICO'), false);
});

test('never opens a second checkout while a recurring provider subscription still has access', () => {
  const subscription = {
    status: 'ACTIVE',
    endDate: new Date('2026-07-10T12:00:00.000Z'),
    source: 'IYZICO',
    isRecurring: true,
  };
  assert.equal(canPurchaseSubscription(subscription, now, 'IYZICO'), false);
  assert.equal(canPurchaseSubscription(subscription, now, 'APPLE'), false);
});

test('keeps a cancelled iyzico subscription exclusive until its paid period ends', () => {
  const subscription = {
    status: 'CANCELLED',
    endDate: new Date('2026-07-10T12:00:00.000Z'),
    source: 'IYZICO',
    isRecurring: false,
  };
  assert.equal(canPurchaseSubscription(subscription, now, 'IYZICO'), false);
  assert.equal(canPurchaseSubscription(subscription, now, 'GOOGLE_PLAY'), false);
});

test('uses verified Stripe metadata as the checkout plan source', () => {
  assert.deepEqual(
    resolveCheckoutMetadata(
      { businessId: 'business-1', plan: 'MONTHLY', billingType: 'one_time' },
      'business-1',
    ),
    { plan: 'MONTHLY', billingType: 'one_time' },
  );
});

test('rejects Stripe metadata belonging to another business', () => {
  assert.throws(
    () =>
      resolveCheckoutMetadata(
        { businessId: 'business-2', plan: 'MONTHLY', billingType: 'one_time' },
        'business-1',
      ),
    /başka bir işletmeye ait/,
  );
});

test('adds exact calendar plan months without overflowing month ends', () => {
  const base = new Date('2026-01-31T10:30:00.000Z');
  assert.equal(addCalendarMonths(base, 1).toISOString(), '2026-02-28T10:30:00.000Z');
  assert.equal(addCalendarMonths(base, 3).toISOString(), '2026-04-30T10:30:00.000Z');
  assert.equal(addCalendarMonths(base, 6).toISOString(), '2026-07-31T10:30:00.000Z');
  assert.equal(addCalendarMonths(base, 12).toISOString(), '2027-01-31T10:30:00.000Z');
});

test('keeps plan durations canonical even if stored configuration is wrong', () => {
  assert.equal(planMonthsForKey('MONTHLY'), 1);
  assert.equal(planMonthsForKey('QUARTERLY'), 3);
  assert.equal(planMonthsForKey('BIANNUAL'), 6);
  assert.equal(planMonthsForKey('ANNUAL'), 12);
});
