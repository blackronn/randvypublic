import { generateKeyPairSync } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { verifyAppleSubscriptionTransaction } from './apple-app-store.js';

const originalEnv = { ...process.env };

function signedTransaction(environment: 'Production' | 'Sandbox') {
  const payload = {
    transactionId: 'transaction-1',
    originalTransactionId: 'original-1',
    bundleId: 'com.randvy.app',
    productId: 'com.randvy.business.monthly',
    purchaseDate: Date.parse('2026-08-01T00:00:00.000Z'),
    expiresDate: Date.parse('2099-09-01T00:00:00.000Z'),
    environment,
  };
  return `header.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.signature`;
}

function appleResponse(environment: 'Production' | 'Sandbox') {
  return new Response(JSON.stringify({ signedTransactionInfo: signedTransaction(environment) }), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  });
}

describe('verifyAppleSubscriptionTransaction environment isolation', () => {
  beforeEach(() => {
    const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    process.env.APPLE_ISSUER_ID = 'issuer-id';
    process.env.APPLE_KEY_ID = 'key-id';
    process.env.APPLE_BUNDLE_ID = 'com.randvy.app';
    process.env.APPLE_PRIVATE_KEY = privateKey.export({ format: 'pem', type: 'pkcs8' }).toString();
    process.env.APPLE_APP_STORE_ENV = 'auto';
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    process.env = { ...originalEnv };
  });

  it('does not fall back to sandbox when production lookup fails in production', async () => {
    process.env.NODE_ENV = 'production';
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ errorMessage: 'not found' }), { status: 404 }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(verifyAppleSubscriptionTransaction('transaction-1')).rejects.toMatchObject({
      statusCode: 400,
      code: 'BAD_REQUEST',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toContain('api.storekit.itunes.apple.com');
  });

  it('rejects an explicit sandbox configuration in production', async () => {
    process.env.NODE_ENV = 'production';
    process.env.APPLE_APP_STORE_ENV = 'sandbox';
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    await expect(verifyAppleSubscriptionTransaction('transaction-1')).rejects.toMatchObject({
      statusCode: 503,
      code: 'SERVICE_UNAVAILABLE',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects a sandbox payload returned during production verification', async () => {
    process.env.NODE_ENV = 'production';
    const fetchMock = vi.fn().mockResolvedValue(appleResponse('Sandbox'));
    vi.stubGlobal('fetch', fetchMock);

    await expect(verifyAppleSubscriptionTransaction('transaction-1')).rejects.toMatchObject({
      statusCode: 400,
      code: 'BAD_REQUEST',
    });
  });

  it('keeps auto production-to-sandbox fallback available outside production', async () => {
    process.env.NODE_ENV = 'test';
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ errorMessage: 'not found' }), { status: 404 }))
      .mockResolvedValueOnce(appleResponse('Sandbox'));
    vi.stubGlobal('fetch', fetchMock);

    await expect(verifyAppleSubscriptionTransaction('transaction-1')).resolves.toMatchObject({
      transaction: { environment: 'Sandbox' },
      plan: 'MONTHLY',
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1]?.[0]).toContain('api.storekit-sandbox.itunes.apple.com');
  });
});
