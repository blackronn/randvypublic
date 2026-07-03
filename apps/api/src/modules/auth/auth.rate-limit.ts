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

// E-posta doğrulama (OTP) brute-force koruması.
// Kod 6 haneli (900k olasılık) ve genel bir token araması olduğu için, hız
// sınırı olmadan hedefli bir saldırgan 1 saatlik pencerede kodu deneyerek
// hesabı ele geçirebilirdi (verify başarıda otomatik login token döner).
// IP başına 10/15dk, tarama hızını uygulanamaz kılar.
export const verifyEmailRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    data: null,
    error: 'TOO_MANY_REQUESTS',
    message: 'Çok fazla doğrulama denemesi. 15 dakika sonra tekrar deneyin.',
  },
  keyGenerator: (req) => req.ip ?? req.socket.remoteAddress ?? 'unknown',
});

// Kayıt (register) — enumeration + spam koruması.
// register, "bu e-posta/telefon zaten kayıtlı" gibi ayırt edici hatalar döndürüyor;
// IP başına saatte 20 ile toplu enumeration'ı (hangi e-postalar kayıtlı taraması) yavaşlat.
export const registerRateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    data: null,
    error: 'TOO_MANY_REQUESTS',
    message: 'Çok fazla kayıt denemesi. 1 saat sonra tekrar deneyin.',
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
