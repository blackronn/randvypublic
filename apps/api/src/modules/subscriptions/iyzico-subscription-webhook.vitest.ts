import { describe, expect, it } from 'vitest';
import {
  createIyzicoSubscriptionWebhookSignature,
  type IyzicoSubscriptionWebhookPayload,
  verifyIyzicoSubscriptionWebhookSignature,
} from './iyzico-subscription-webhook.js';

const event: IyzicoSubscriptionWebhookPayload = {
  orderReferenceCode: 'order-1',
  customerReferenceCode: 'customer-1',
  subscriptionReferenceCode: 'subscription-1',
  iyziReferenceCode: 'event-1',
  iyziEventType: 'subscription.order.success',
  iyziEventTime: 1785589200000,
};

describe('iyzico subscription webhook signature', () => {
  it('uses the documented merchant+secret+event+subscription+order+customer order', () => {
    const signature = createIyzicoSubscriptionWebhookSignature({
      merchantId: '3404590', secretKey: 'secret-key', event,
    });

    expect(verifyIyzicoSubscriptionWebhookSignature({
      merchantId: '3404590', secretKey: 'secret-key', event, signature,
    })).toBe(true);
    expect(verifyIyzicoSubscriptionWebhookSignature({
      merchantId: '3404590', secretKey: 'wrong-key', event, signature,
    })).toBe(false);
  });

  it('rejects missing and malformed signatures', () => {
    expect(verifyIyzicoSubscriptionWebhookSignature({
      merchantId: '3404590', secretKey: 'secret-key', event, signature: undefined,
    })).toBe(false);
    expect(verifyIyzicoSubscriptionWebhookSignature({
      merchantId: '3404590', secretKey: 'secret-key', event, signature: 'bad',
    })).toBe(false);
  });
});
