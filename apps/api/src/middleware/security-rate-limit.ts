import rateLimit from 'express-rate-limit';
import type { Request } from 'express';
import { normalizePhone } from '../utils/phone.js';
import { createRateLimitStore, privateRateLimitKey } from './rate-limit-store.js';

function ipKey(req: Request): string {
  return req.ip ?? req.socket.remoteAddress ?? 'unknown';
}

function jsonMessage(message: string) {
  return {
    success: false,
    data: null,
    error: 'TOO_MANY_REQUESTS',
    message,
  };
}

// Uygulama genelinde kaba trafik/DoS freni. Hassas ve maliyetli uçlarda
// aşağıdaki daha dar limitler ayrıca uygulanır.
export const globalApiRateLimiter = rateLimit({
  store: createRateLimitStore('global-api'),
  windowMs: 15 * 60 * 1000,
  max: 1_000,
  standardHeaders: true,
  legacyHeaders: false,
  message: jsonMessage('Çok fazla istek gönderildi. Lütfen kısa süre sonra tekrar deneyin.'),
  keyGenerator: ipKey,
});

// Google Places çağrıları sunucu anahtarımızla yapıldığı ve ücret/kota tükettiği
// için public bırakılabilir ama sınırsız bırakılamaz.
export const placesRateLimiter = rateLimit({
  store: createRateLimitStore('places'),
  windowMs: 10 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: jsonMessage('Çok fazla konum araması yapıldı. Lütfen birkaç dakika sonra tekrar deneyin.'),
  keyGenerator: ipKey,
});

export const guestOtpIpRateLimiter = rateLimit({
  store: createRateLimitStore('guest-otp-ip'),
  windowMs: 60 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: jsonMessage('Bu bağlantıdan çok fazla doğrulama kodu istendi. Lütfen daha sonra tekrar deneyin.'),
  keyGenerator: ipKey,
});

export const guestOtpPhoneRateLimiter = rateLimit({
  store: createRateLimitStore('guest-otp-phone'),
  windowMs: 60 * 60 * 1000,
  max: 3,
  standardHeaders: true,
  legacyHeaders: false,
  message: jsonMessage('Bu telefon için çok fazla doğrulama kodu istendi. Lütfen daha sonra tekrar deneyin.'),
  keyGenerator: (req) => {
    const phone = normalizePhone(req.body?.phone);
    return phone ? privateRateLimitKey(phone) : `invalid:${ipKey(req)}`;
  },
});

export const guestOtpConfirmRateLimiter = rateLimit({
  store: createRateLimitStore('guest-otp-confirm'),
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: jsonMessage('Çok fazla hatalı doğrulama denemesi yapıldı. Lütfen daha sonra tekrar deneyin.'),
  keyGenerator: (req) => `${ipKey(req)}:${privateRateLimitKey(String(req.body?.verificationId ?? 'unknown'))}`,
});

export const guestOtpEmailRateLimiter = rateLimit({
  store: createRateLimitStore('guest-otp-email'),
  windowMs: 60 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: jsonMessage('Bu doğrulama için çok fazla e-posta kodu istendi. Lütfen daha sonra tekrar deneyin.'),
  keyGenerator: (req) => {
    const verificationId = String(req.body?.verificationId ?? 'unknown');
    return `${ipKey(req)}:${privateRateLimitKey(verificationId)}`;
  },
});

export const guestBookingRateLimiter = rateLimit({
  store: createRateLimitStore('guest-booking'),
  windowMs: 24 * 60 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: jsonMessage('Günlük misafir randevu sınırına ulaşıldı.'),
  keyGenerator: (req) => {
    const phone = normalizePhone(req.body?.phone) ?? 'unknown';
    return `${ipKey(req)}:${privateRateLimitKey(phone)}`;
  },
});

export const uploadRateLimiter = rateLimit({
  store: createRateLimitStore('upload'),
  windowMs: 60 * 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: jsonMessage('Çok fazla dosya yüklendi. Lütfen daha sonra tekrar deneyin.'),
  keyGenerator: (req) => req.user?.userId ?? ipKey(req),
});

export const supportTicketRateLimiter = rateLimit({
  store: createRateLimitStore('support'),
  windowMs: 60 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: jsonMessage('Çok fazla destek kaydı oluşturuldu. Lütfen daha sonra tekrar deneyin.'),
  keyGenerator: (req) => req.user?.userId ?? ipKey(req),
});

export const qrScanRateLimiter = rateLimit({
  store: createRateLimitStore('qr-scan'),
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: jsonMessage('Çok fazla QR isteği gönderildi.'),
  keyGenerator: ipKey,
});

// Misafir iptal baglantisi (GET ozet + POST iptal) — oturumsuz, token ile
// acik. IP basina siki limit: token tahmin/brute-force denemesi ve otomatik
// tarama burada durmali; gercek kullanici bir randevu icin 2-3 istek yapar.
export const appointmentCancelLinkRateLimiter = rateLimit({
  store: createRateLimitStore('appointment-cancel-link'),
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: jsonMessage('Çok fazla istek gönderildi. Lütfen birkaç dakika sonra tekrar deneyin.'),
  keyGenerator: ipKey,
});
