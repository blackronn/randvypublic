import { createHmac, timingSafeEqual } from 'node:crypto';
import { Router, type Request, type Router as ExpressRouter } from 'express';

export const metaWhatsAppWebhookRouter: ExpressRouter = Router();

type RawBodyRequest = Request & { rawBody?: Buffer };

export function isValidMetaSignature(
  rawBody: Buffer,
  signatureHeader: string | undefined,
  appSecret: string,
): boolean {
  if (!signatureHeader?.startsWith('sha256=')) return false;

  const suppliedHex = signatureHeader.slice('sha256='.length);
  if (!/^[a-f0-9]{64}$/i.test(suppliedHex)) return false;

  const expected = createHmac('sha256', appSecret).update(rawBody).digest();
  const supplied = Buffer.from(suppliedHex, 'hex');
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

metaWhatsAppWebhookRouter.get('/', (req, res) => {
  const verifyToken = process.env.META_WHATSAPP_WEBHOOK_VERIFY_TOKEN?.trim();
  if (!verifyToken) {
    console.error('[meta-whatsapp] META_WHATSAPP_WEBHOOK_VERIFY_TOKEN ayarlanmamis');
    res.status(503).send('Webhook yapilandirilmamis');
    return;
  }

  const mode = String(req.query['hub.mode'] ?? '');
  const token = String(req.query['hub.verify_token'] ?? '');
  const challenge = String(req.query['hub.challenge'] ?? '');

  if (mode !== 'subscribe' || token !== verifyToken || !challenge) {
    console.warn('[meta-whatsapp] Webhook dogrulamasi reddedildi');
    res.status(403).send('Dogrulama basarisiz');
    return;
  }

  res.status(200).type('text/plain').send(challenge);
});

metaWhatsAppWebhookRouter.post('/', (req: RawBodyRequest, res) => {
  const appSecret = process.env.META_WHATSAPP_APP_SECRET?.trim();
  if (!appSecret) {
    console.error('[meta-whatsapp] META_WHATSAPP_APP_SECRET ayarlanmamis');
    res.status(503).json({ received: false });
    return;
  }

  const signature = req.get('x-hub-signature-256');
  if (!req.rawBody || !isValidMetaSignature(req.rawBody, signature, appSecret)) {
    console.warn('[meta-whatsapp] Gecersiz webhook imzasi');
    res.status(401).json({ received: false });
    return;
  }

  // Okundu/teslim edildi olaylarini DB'ye yazmiyoruz. Yalnizca basarisiz
  // teslimleri operasyonel loga aliyoruz; webhook her durumda hizla 200 doner.
  const entries = Array.isArray(req.body?.entry) ? req.body.entry : [];
  for (const entry of entries) {
    const changes = Array.isArray(entry?.changes) ? entry.changes : [];
    for (const change of changes) {
      const statuses = Array.isArray(change?.value?.statuses)
        ? change.value.statuses
        : [];
      for (const status of statuses) {
        if (status?.status === 'failed') {
          console.error('[meta-whatsapp] Mesaj teslim edilemedi', {
            messageId: status.id,
            recipientId: status.recipient_id,
            errors: status.errors,
          });
        }
      }
    }
  }

  res.status(200).json({ received: true });
});
