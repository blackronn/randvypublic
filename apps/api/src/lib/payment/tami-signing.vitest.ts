import { createHmac, timingSafeEqual } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createPgAuthToken, createSecurityHash } from './tami-signing.js';

function decodeBase64Url(value: string) {
  return Buffer.from(value, 'base64url');
}

describe('createPgAuthToken', () => {
  it('builds the PG auth token with merchant and terminal numbers', () => {
    expect(createPgAuthToken({
      merchantNumber: '77006950',
      terminalNumber: '84006953',
      secretKey: '0edad05a-7ea7-40f1-a80c-d600121ca51b',
    })).toMatch(/^77006950:84006953:[A-Za-z0-9+/]+=*$/);
  });
});

describe('createSecurityHash', () => {
  it('creates an HS512 compact JWS over the exact JSON body bytes', () => {
    const keyBase64Url = Buffer.from('sandbox-tami-jwk-secret').toString('base64url');
    const kid = 'sandbox-key-id';
    const body = {
      orderId: 'ORDER-123',
      amount: 1500.5,
      currency: 'TRY',
    };

    const token = createSecurityHash({ kid, keyBase64Url, body });
    const [encodedHeader, encodedPayload, encodedSignature] = token.split('.');

    expect(encodedHeader).toBeTruthy();
    expect(encodedPayload).toBeTruthy();
    expect(encodedSignature).toBeTruthy();

    const header = JSON.parse(decodeBase64Url(encodedHeader).toString('utf8'));
    const payloadBuffer = decodeBase64Url(encodedPayload);
    const payloadText = payloadBuffer.toString('utf8');
    const signature = decodeBase64Url(encodedSignature);
    const signingInput = Buffer.from(`${encodedHeader}.${encodedPayload}`, 'utf8');
    const expectedSignature = createHmac('sha512', decodeBase64Url(keyBase64Url))
      .update(signingInput)
      .digest();

    expect(header).toEqual({ alg: 'HS512', typ: 'JWT', kid });
    expect(payloadBuffer.equals(Buffer.from(JSON.stringify(body), 'utf8'))).toBe(true);
    expect(payloadText).toBe(JSON.stringify(body));
    expect(timingSafeEqual(signature, expectedSignature)).toBe(true);
  });
});
