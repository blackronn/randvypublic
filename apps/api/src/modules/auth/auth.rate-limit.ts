import rateLimit from 'express-rate-limit';
import { RedisStore } from 'rate-limit-redis';
import { redis } from '../../lib/redis.js';

export const loginRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  passOnStoreError: true,
  message: {
    success: false,
    data: null,
    error: 'TOO_MANY_REQUESTS',
    message: 'Çok fazla giriş denemesi. 15 dakika sonra tekrar deneyin.',
  },
  store: new RedisStore({
    sendCommand: (...args: string[]) =>
      redis.call(args[0], ...args.slice(1)) as ReturnType<typeof redis.call>,
    prefix: 'rl:login:',
  }),
  keyGenerator: (req) => req.ip ?? req.socket.remoteAddress ?? 'unknown',
});

export const forgotPasswordRateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 3,
  standardHeaders: true,
  legacyHeaders: false,
  passOnStoreError: true,
  message: {
    success: false,
    data: null,
    error: 'TOO_MANY_REQUESTS',
    message: 'Çok fazla şifre sıfırlama isteği. 1 saat sonra tekrar deneyin.',
  },
  store: new RedisStore({
    sendCommand: (...args: string[]) =>
      redis.call(args[0], ...args.slice(1)) as ReturnType<typeof redis.call>,
    prefix: 'rl:forgot:',
  }),
  keyGenerator: (req) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.toLowerCase() : 'unknown';
    return email;
  },
});
