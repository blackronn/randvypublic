import { createHash } from 'node:crypto';
import Redis from 'ioredis';
import { RedisStore, type RedisReply } from 'rate-limit-redis';

const redisUrl = process.env.REDIS_URL?.trim();

// REDIS_URL tanimliysa tum Railway instance'lari ayni sayaci kullanir. Yoksa
// express-rate-limit kendi bellek deposuna geri doner (lokal/tek instance).
const redisClient = redisUrl
  ? new Redis(redisUrl, {
      connectTimeout: 5_000,
      maxRetriesPerRequest: 1,
      enableReadyCheck: true,
    })
  : null;

redisClient?.on('error', (error) => {
  // URL/credential loglama; sadece operasyonel hata metnini yaz.
  console.error('[rate-limit] Redis baglanti hatasi:', error.message);
});

export function createRateLimitStore(prefix: string): RedisStore | undefined {
  if (!redisClient) return undefined;

  return new RedisStore({
    prefix: `randvy:rate-limit:${prefix}:`,
    sendCommand: (...args: string[]) =>
      redisClient.call(args[0]!, ...args.slice(1)) as Promise<RedisReply>,
  });
}

// E-posta/telefon gibi kisisel verileri Redis anahtarinda duz metin tutma.
export function privateRateLimitKey(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}
