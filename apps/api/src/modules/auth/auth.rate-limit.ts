import rateLimit from 'express-rate-limit';
import type { Request } from 'express';
import {
  createRateLimitStore,
  privateRateLimitKey,
} from '../../middleware/rate-limit-store.js';

function ipKey(req: Request): string {
  return req.ip ?? req.socket.remoteAddress ?? 'unknown';
}

function emailKey(req: Request): string {
  const email = typeof req.body?.email === 'string'
    ? req.body.email.trim().toLowerCase()
    : 'unknown';
  return privateRateLimitKey(email);
}

const tooMany = (message: string) => ({
  success: false,
  data: null,
  error: 'TOO_MANY_REQUESTS',
  message,
});

export const loginRateLimiter = rateLimit({
  store: createRateLimitStore('login-ip'),
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: tooMany('Çok fazla giriş denemesi. 15 dakika sonra tekrar deneyin.'),
  keyGenerator: ipKey,
});

// Dagitik IP saldirilarinda da tek bir hesaba sifre denemesi sinirlanir.
export const loginAccountRateLimiter = rateLimit({
  store: createRateLimitStore('login-account'),
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: tooMany('Bu hesap için çok fazla giriş denemesi yapıldı. Lütfen daha sonra tekrar deneyin.'),
  keyGenerator: emailKey,
});

// E-posta doğrulama (OTP) brute-force koruması.
// Kod 6 haneli (900k olasılık) ve genel bir token araması olduğu için, hız
// sınırı olmadan hedefli bir saldırgan 1 saatlik pencerede kodu deneyerek
// hesabı ele geçirebilirdi (verify başarıda otomatik login token döner).
// IP başına 10/15dk, tarama hızını uygulanamaz kılar.
export const verifyEmailRateLimiter = rateLimit({
  store: createRateLimitStore('verify-email-ip'),
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: tooMany('Çok fazla doğrulama denemesi. 15 dakika sonra tekrar deneyin.'),
  keyGenerator: ipKey,
});

export const verifyEmailAccountRateLimiter = rateLimit({
  store: createRateLimitStore('verify-email-account'),
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: tooMany('Bu hesap için çok fazla doğrulama denemesi yapıldı.'),
  keyGenerator: emailKey,
});

// Kayıt (register) — enumeration + spam koruması.
// register, "bu e-posta/telefon zaten kayıtlı" gibi ayırt edici hatalar döndürüyor;
// IP başına saatte 20 ile toplu enumeration'ı (hangi e-postalar kayıtlı taraması) yavaşlat.
export const registerRateLimiter = rateLimit({
  store: createRateLimitStore('register-ip'),
  windowMs: 60 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: tooMany('Çok fazla kayıt denemesi. 1 saat sonra tekrar deneyin.'),
  keyGenerator: ipKey,
});

export const forgotPasswordRateLimiter = rateLimit({
  store: createRateLimitStore('forgot-password-account'),
  windowMs: 60 * 60 * 1000,
  max: 3,
  standardHeaders: true,
  legacyHeaders: false,
  message: tooMany('Çok fazla şifre sıfırlama isteği. 1 saat sonra tekrar deneyin.'),
  keyGenerator: emailKey,
});

export const forgotPasswordIpRateLimiter = rateLimit({
  store: createRateLimitStore('forgot-password-ip'),
  windowMs: 60 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: tooMany('Bu bağlantıdan çok fazla şifre sıfırlama isteği gönderildi.'),
  keyGenerator: ipKey,
});

// Doğrulama kodu yeniden gönderimi: aynı güvenlik sınırları korunur fakat
// kullanıcıya şifre sıfırlamayla ilgisiz, doğru hata mesajları döner.
export const resendVerificationRateLimiter = rateLimit({
  store: createRateLimitStore('resend-verification-account'),
  windowMs: 60 * 60 * 1000,
  max: 3,
  standardHeaders: true,
  legacyHeaders: false,
  message: tooMany('Çok fazla doğrulama kodu isteği. 1 saat sonra tekrar deneyin.'),
  keyGenerator: emailKey,
});

export const resendVerificationIpRateLimiter = rateLimit({
  store: createRateLimitStore('resend-verification-ip'),
  windowMs: 60 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: tooMany('Bu bağlantıdan çok fazla doğrulama kodu isteği gönderildi.'),
  keyGenerator: ipKey,
});

export const refreshTokenRateLimiter = rateLimit({
  store: createRateLimitStore('refresh-token-ip'),
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: tooMany('Çok fazla oturum yenileme isteği gönderildi.'),
  keyGenerator: ipKey,
});

export const resetPasswordRateLimiter = rateLimit({
  store: createRateLimitStore('reset-password-ip'),
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: tooMany('Çok fazla şifre değiştirme denemesi yapıldı.'),
  keyGenerator: ipKey,
});

export const emailChangeRequestRateLimiter = rateLimit({
  store: createRateLimitStore('email-change-request-ip'),
  windowMs: 60 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: tooMany('Çok fazla e-posta değişikliği isteği. 1 saat sonra tekrar deneyin.'),
  keyGenerator: ipKey,
});

export const emailChangeConfirmRateLimiter = rateLimit({
  store: createRateLimitStore('email-change-confirm-ip'),
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: tooMany('Çok fazla doğrulama denemesi. 15 dakika sonra tekrar deneyin.'),
  keyGenerator: ipKey,
});
