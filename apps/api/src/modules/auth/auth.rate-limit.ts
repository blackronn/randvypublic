import rateLimit from 'express-rate-limit';

// Not: Redis kaldırıldı. Tek instance / düşük trafik için bellek-içi sayaç yeterli.
// Cloud Run birden çok instance'a ölçeklenirse limit instance başına işler (MVP için kabul edilebilir).
export const loginRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    data: null,
    error: 'TOO_MANY_REQUESTS',
    message: 'Çok fazla giriş denemesi. 15 dakika sonra tekrar deneyin.',
  },
  keyGenerator: (req) => req.ip ?? req.socket.remoteAddress ?? 'unknown',
});

export const forgotPasswordRateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 3,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    data: null,
    error: 'TOO_MANY_REQUESTS',
    message: 'Çok fazla şifre sıfırlama isteği. 1 saat sonra tekrar deneyin.',
  },
  keyGenerator: (req) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.toLowerCase() : 'unknown';
    return email;
  },
});
