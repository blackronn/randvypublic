import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

const PREFIX = 'enc:v1:';

function deriveKey(source: string): Buffer {
  return createHash('sha256').update(`randvy:google-calendar:${source}`).digest();
}

function encryptionKeys(): Buffer[] {
  const sources = [
    process.env.GOOGLE_CALENDAR_TOKEN_ENCRYPTION_KEY?.trim(),
    process.env.JWT_SECRET?.trim(),
  ].filter((value): value is string => Boolean(value && value.length >= 16));
  if (sources.length === 0) {
    throw new Error('Google Calendar token encryption key is not configured');
  }
  return [...new Set(sources)].map(deriveKey);
}

export function isSealedSecret(value: string): boolean {
  return value.startsWith(PREFIX);
}

export function sealSecret(value: string): string {
  if (isSealedSecret(value)) return value;
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKeys()[0]!, iv);
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString('base64url')}:${tag.toString('base64url')}:${encrypted.toString('base64url')}`;
}

export function openSecret(value: string): string {
  // Eski kayıtlar geçiş sırasında düz metin olabilir. İlk kullanımlarında
  // servis bunları şifreli biçimde tekrar kaydeder.
  if (!isSealedSecret(value)) return value;

  const parts = value.slice(PREFIX.length).split(':');
  if (parts.length !== 3) throw new Error('Encrypted secret format is invalid');
  const [ivRaw, tagRaw, encryptedRaw] = parts;
  let lastError: unknown;
  for (const key of encryptionKeys()) {
    try {
      const decipher = createDecipheriv(
        'aes-256-gcm',
        key,
        Buffer.from(ivRaw, 'base64url'),
      );
      decipher.setAuthTag(Buffer.from(tagRaw, 'base64url'));
      return Buffer.concat([
        decipher.update(Buffer.from(encryptedRaw, 'base64url')),
        decipher.final(),
      ]).toString('utf8');
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Encrypted secret cannot be opened');
}

export function needsSecretReseal(value: string): boolean {
  if (!isSealedSecret(value)) return true;
  const [primary] = encryptionKeys();
  const parts = value.slice(PREFIX.length).split(':');
  if (parts.length !== 3 || !primary) return true;
  const [ivRaw, tagRaw, encryptedRaw] = parts;
  try {
    const decipher = createDecipheriv('aes-256-gcm', primary, Buffer.from(ivRaw, 'base64url'));
    decipher.setAuthTag(Buffer.from(tagRaw, 'base64url'));
    decipher.update(Buffer.from(encryptedRaw, 'base64url'));
    decipher.final();
    return false;
  } catch {
    return true;
  }
}
