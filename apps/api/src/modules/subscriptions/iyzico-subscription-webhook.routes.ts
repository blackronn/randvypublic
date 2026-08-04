import { Router } from 'express';
import { getIyzicoWebhookConfig } from '../../lib/payment/iyzico.config.js';
import { asyncHandler } from '../../utils/errors.js';
import {
  processIyzicoSubscriptionWebhook,
  type IyzicoSubscriptionWebhookPayload,
  verifyIyzicoSubscriptionWebhookSignature,
} from './iyzico-subscription-webhook.js';

export const iyzicoSubscriptionWebhookRouter = Router();

function parseWebhookPayload(body: unknown): IyzicoSubscriptionWebhookPayload | null {
  if (!body || typeof body !== 'object') return null;
  const candidate = body as Record<string, unknown>;
  const eventType = candidate.iyziEventType;
  if (eventType !== 'subscription.order.success' && eventType !== 'subscription.order.failure') return null;
  const required = [
    'orderReferenceCode', 'customerReferenceCode', 'subscriptionReferenceCode', 'iyziReferenceCode',
  ] as const;
  if (required.some((key) => typeof candidate[key] !== 'string' || !String(candidate[key]).trim())) return null;
  if (typeof candidate.iyziEventTime !== 'number' || !Number.isFinite(candidate.iyziEventTime)) return null;
  return {
    orderReferenceCode: String(candidate.orderReferenceCode),
    customerReferenceCode: String(candidate.customerReferenceCode),
    subscriptionReferenceCode: String(candidate.subscriptionReferenceCode),
    iyziReferenceCode: String(candidate.iyziReferenceCode),
    iyziEventType: eventType,
    iyziEventTime: candidate.iyziEventTime,
  };
}

iyzicoSubscriptionWebhookRouter.post(
  '/',
  asyncHandler(async (req, res) => {
    // Bu iki kapi da iyzico_webhook_events'e yazmadan once calisiyor. Sessiz
    // reddedilirlerse olay hicbir iz birakmaz: ne DB kaydi ne log. Yenileme
    // webhook'u boyle dusunce tahsilat gerceklesir ama abonelik uzamaz ve
    // sebebi sonradan tespit edilemez — o yuzden ikisi de loglanir.
    const event = parseWebhookPayload(req.body);
    if (!event) {
      console.warn('[iyzico-webhook] Gecersiz payload, islenmedi:', {
        eventType: (req.body as Record<string, unknown> | null)?.iyziEventType ?? null,
        keys: req.body && typeof req.body === 'object' ? Object.keys(req.body) : null,
      });
      res.status(400).json({ error: 'Gecersiz iyzico abonelik webhook payloadi' });
      return;
    }

    const config = getIyzicoWebhookConfig();
    const signatureHeader = req.get('x-iyz-signature-v3');
    if (!verifyIyzicoSubscriptionWebhookSignature({
      merchantId: config.merchantId,
      secretKey: config.secretKey,
      event,
      signature: signatureHeader,
    })) {
      // Referans kodlari loglanir ki hangi abonelik/siparis kaybedildigi
      // bulunabilsin. Imza ve secret ASLA loglanmaz.
      console.error('[iyzico-webhook] Imza dogrulanamadi, olay islenmedi:', {
        eventType: event.iyziEventType,
        subscriptionReferenceCode: event.subscriptionReferenceCode,
        orderReferenceCode: event.orderReferenceCode,
        iyziReferenceCode: event.iyziReferenceCode,
        signaturePresent: Boolean(signatureHeader),
      });
      res.status(401).json({ error: 'Gecersiz iyzico webhook imzasi' });
      return;
    }

    const result = await processIyzicoSubscriptionWebhook(event);
    res.status(200).json({ received: true, duplicate: result.duplicate });
  }),
);
