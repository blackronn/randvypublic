import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { isValidMetaSignature } from './meta-whatsapp-webhook.routes.js';

describe('Meta WhatsApp webhook signature', () => {
  it('accepts a valid X-Hub-Signature-256 value', () => {
    const body = Buffer.from(JSON.stringify({ object: 'whatsapp_business_account' }));
    const secret = 'test-app-secret';
    const signature = `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;

    expect(isValidMetaSignature(body, signature, secret)).toBe(true);
  });

  it('rejects missing, malformed and invalid signatures', () => {
    const body = Buffer.from('{}');
    expect(isValidMetaSignature(body, undefined, 'secret')).toBe(false);
    expect(isValidMetaSignature(body, 'sha256=not-hex', 'secret')).toBe(false);
    expect(isValidMetaSignature(body, `sha256=${'0'.repeat(64)}`, 'secret')).toBe(false);
  });

  it('answers Meta verification and validates signed POST callbacks', async () => {
    const oldToken = process.env.META_WHATSAPP_WEBHOOK_VERIFY_TOKEN;
    const oldSecret = process.env.META_WHATSAPP_APP_SECRET;
    const oldJwtSecret = process.env.JWT_SECRET;
    process.env.META_WHATSAPP_WEBHOOK_VERIFY_TOKEN = 'verify-test-token';
    process.env.META_WHATSAPP_APP_SECRET = 'test-app-secret';
    process.env.JWT_SECRET = 'test-jwt-secret-at-least-16-characters';

    const { createApp } = await import('../../app.js');
    const server = createApp().listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Test server portu alinamadi');
    const baseUrl = `http://127.0.0.1:${address.port}`;

    try {
      const query = new URLSearchParams({
        'hub.mode': 'subscribe',
        'hub.verify_token': 'verify-test-token',
        'hub.challenge': 'meta-challenge-123',
      });
      const verifyResponse = await fetch(`${baseUrl}/api/webhooks/whatsapp/meta?${query}`);
      expect(verifyResponse.status).toBe(200);
      expect(await verifyResponse.text()).toBe('meta-challenge-123');

      const rawBody = JSON.stringify({ object: 'whatsapp_business_account', entry: [] });
      const signature = `sha256=${createHmac('sha256', 'test-app-secret').update(rawBody).digest('hex')}`;
      const postResponse = await fetch(`${baseUrl}/api/webhooks/whatsapp/meta`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-hub-signature-256': signature,
        },
        body: rawBody,
      });
      expect(postResponse.status).toBe(200);
      expect(await postResponse.json()).toEqual({ received: true });
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
      });
      if (oldToken === undefined) delete process.env.META_WHATSAPP_WEBHOOK_VERIFY_TOKEN;
      else process.env.META_WHATSAPP_WEBHOOK_VERIFY_TOKEN = oldToken;
      if (oldSecret === undefined) delete process.env.META_WHATSAPP_APP_SECRET;
      else process.env.META_WHATSAPP_APP_SECRET = oldSecret;
      if (oldJwtSecret === undefined) delete process.env.JWT_SECRET;
      else process.env.JWT_SECRET = oldJwtSecret;
    }
  });
});
