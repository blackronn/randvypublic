import jwt from 'jsonwebtoken';
import { AppError, ErrorCodes } from './errors.js';

/**
 * MISAFIR IPTAL BAGLANTISI TOKEN'I
 *
 * Onay WhatsApp/e-posta/SMS'ine konan "Randevuyu iptal et" baglantisi icin
 * imzali, URL-safe bir JWT. Uye olmayan musterinin oturumu yok; bu token
 * "bu randevuyu iptal etme hakki" demek. Bu yuzden:
 *  - Yuk yalnizca randevu id'si (sub). Telefon/isim KOYMUYORUZ: URL'ler
 *    proxy/sunucu loglarina duser, kisisel veri sizmasin.
 *  - purpose claim'i ZORUNLU: access/refresh/return-state token'lari ayni
 *    JWT_SECRET ile imzalaniyor; purpose kontrolu olmazsa calinmis bir
 *    refresh token bu ucta "gecerli" sayilirdi.
 *  - exp = max(randevu baslangici + 24 saat, uretim + 90 gun). Salt
 *    startTime'a baglanmaz: isletme randevuyu ILERI bir tarihe ertelerse
 *    onay mesajindaki baglanti randevu hala aktifken olmemeli (erteleme
 *    sablonu yeni baglanti tasimiyor). "Gecmis randevu" ve "2 saat kala
 *    iptal edilemez" kararlari token'da DEGIL DB'de (evaluateCancelLink).
 *    Token sadece "hangi randevu"yu kanitlar, "iptal edilebilir mi"ye
 *    sunucu bakar; 90 gun yalnizca sonsuz omurlu baglantiyi engelleyen tavan.
 *  - alg HS256 sabit, dogrulamada algorithms listesi verilir (alg:none/RS
 *    karisikligi engeli).
 */
const CANCEL_TOKEN_PURPOSE = 'appointment-cancel';
const CANCEL_TOKEN_AUDIENCE = 'randvy-appointment-cancel';
const CANCEL_TOKEN_ISSUER = 'randvy-api';
const CANCEL_TOKEN_GRACE_AFTER_START_MS = 24 * 60 * 60 * 1000;
const CANCEL_TOKEN_MIN_LIFETIME_MS = 90 * 24 * 60 * 60 * 1000;

function requireJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new AppError('JWT_SECRET ayari eksik', 503, ErrorCodes.SERVICE_UNAVAILABLE);
  }
  return secret;
}

export function createAppointmentCancelToken(appointmentId: string, startTime: Date): string {
  const expMs = Math.max(
    startTime.getTime() + CANCEL_TOKEN_GRACE_AFTER_START_MS,
    Date.now() + CANCEL_TOKEN_MIN_LIFETIME_MS,
  );
  const expSeconds = Math.floor(expMs / 1000);
  return jwt.sign(
    { purpose: CANCEL_TOKEN_PURPOSE, exp: expSeconds },
    requireJwtSecret(),
    {
      algorithm: 'HS256',
      subject: appointmentId,
      audience: CANCEL_TOKEN_AUDIENCE,
      issuer: CANCEL_TOKEN_ISSUER,
    },
  );
}

/**
 * Gecerli token → appointmentId; gecersiz/suresi dolmus/baska amacli → null.
 * Cagiran tarafta null her zaman AYNI generic 404'e cevrilir: "var ama
 * suresi dolmus" ile "hic yok" ayrimi disari sizmasin.
 */
export function verifyAppointmentCancelToken(token: string): { appointmentId: string } | null {
  if (!token || token.length > 1024) return null;
  try {
    const payload = jwt.verify(token, requireJwtSecret(), {
      algorithms: ['HS256'],
      audience: CANCEL_TOKEN_AUDIENCE,
      issuer: CANCEL_TOKEN_ISSUER,
    }) as { purpose?: unknown; sub?: unknown; exp?: unknown };
    if (payload.purpose !== CANCEL_TOKEN_PURPOSE) return null;
    if (typeof payload.sub !== 'string' || !payload.sub) return null;
    // exp yoksa sonsuz omurlu baglanti olur; reddet.
    if (typeof payload.exp !== 'number') return null;
    return { appointmentId: payload.sub };
  } catch {
    return null;
  }
}
