/**
 * PAYLAŞILAN STRIPE CLIENT — lazy init
 * ═══════════════════════════════════════════════════════════════════════
 * `new Stripe('')` — STRIPE_SECRET_KEY tanımsız/boşsa — şu hatayı fırlatır:
 *   "Neither apiKey nor config.authenticator provided"
 *
 * Bu çağrı modül üst seviyesinde yapıldığında, key eksikse API boot anında
 * TAMAMEN çöker — yalnızca ödeme değil, /health dâhil tüm sunucu düşer.
 *
 * Çözüm: client'ı ilk kullanımda (lazy) oluştur ve cache'le. Key yoksa
 * sunucuyu çökertmek yerine anlamlı bir 503 AppError fırlat. Böylece Stripe
 * dışı tüm endpoint'ler (auth, randevu, /health…) key olmadan da çalışır.
 * ═══════════════════════════════════════════════════════════════════════
 */
import Stripe from 'stripe';
import { AppError, ErrorCodes } from '../../utils/errors.js';

// stripe v22 (CJS): default export = constructor; örnek (instance) tipi `Stripe.Stripe`.
let cached: Stripe.Stripe | null = null;

/** STRIPE_SECRET_KEY tanımlı mı? Client'ı oluşturmadan (çökertmeden) kontrol. */
export function isStripeConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY);
}

/**
 * Paylaşılan Stripe client'ını döndürür (lazy singleton).
 * İlk çağrıda oluşturulur ve cache'lenir.
 *
 * @throws {AppError} STRIPE_SECRET_KEY tanımlı değilse 503 — sunucu ayakta
 *   kalır, yalnızca ilgili Stripe isteği başarısız olur.
 */
export function getStripe(): Stripe.Stripe {
  if (cached) return cached;

  const apiKey = process.env.STRIPE_SECRET_KEY;
  if (!apiKey) {
    throw new AppError(
      'Ödeme sistemi şu anda kullanılamıyor (STRIPE_SECRET_KEY tanımlı değil)',
      503,
      ErrorCodes.SERVICE_UNAVAILABLE,
    );
  }

  cached = new Stripe(apiKey);
  return cached;
}
