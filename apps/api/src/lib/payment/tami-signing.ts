import { createHash, createHmac, randomUUID } from 'node:crypto';

function toBase64Url(value: Buffer | string) {
  return Buffer.from(value).toString('base64url');
}

export function createPgAuthToken(input: {
  merchantNumber: string;
  terminalNumber: string;
  secretKey: string;
}): string {
  const digest = createHash('sha256')
    .update(`${input.merchantNumber}${input.terminalNumber}${input.secretKey}`, 'utf8')
    .digest('base64');

  return `${input.merchantNumber}:${input.terminalNumber}:${digest}`;
}

export function createSecurityHash(input: {
  kid: string;
  keyBase64Url: string;
  body: Record<string, unknown>;
}): string {
  const header = toBase64Url(JSON.stringify({
    alg: 'HS512',
    typ: 'JWT',
    kid: input.kid,
  }));
  const payload = toBase64Url(JSON.stringify(input.body));
  const signingInput = `${header}.${payload}`;
  const signature = createHmac('sha512', Buffer.from(input.keyBase64Url, 'base64url'))
    .update(signingInput, 'utf8')
    .digest();

  return `${signingInput}.${toBase64Url(signature)}`;
}

export function createCorrelationId() {
  return randomUUID();
}
