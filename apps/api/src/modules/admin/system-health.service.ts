/**
 * SİSTEM DURUMU KONTROLÜ (admin paneli "Sistem Durumu" sayfası için)
 * ═══════════════════════════════════════════════════════════════════════
 * Her dış bağımlılığı canlı ping'ler: Neon (DB), Stripe, Resend (e-posta),
 * Cloudflare R2 (dosya depolama). Vercel ve Cloudflare için public status
 * sayfalarını (statuspage.io JSON API) sunucudan çeker — tarayıcıda CORS
 * derdi olmasın diye.
 *
 * Her kontrol kendi try/catch + zaman aşımı içinde koşar; biri patlasa da
 * diğerleri raporlanır. Endpoint'in kendisi cevap veriyorsa API (Railway)
 * zaten ayakta demektir.
 */
import { prisma } from '@appointly/database';
import { S3Client, HeadBucketCommand } from '@aws-sdk/client-s3';
import { isStripeConfigured, getStripe } from '../../lib/payment/stripe.client.js';
import { getSelectedPaymentProviderName } from '../../lib/payment/index.js';
import { getTamiConfig } from '../../lib/payment/tami.config.js';
import { getIyzicoConfig } from '../../lib/payment/iyzico.config.js';

export type HealthStatus = 'ok' | 'degraded' | 'down' | 'unconfigured';

export interface HealthCheck {
  key: string;
  label: string;
  status: HealthStatus;
  latencyMs: number | null;
  message: string;
}

const CHECK_TIMEOUT_MS = 6000;

function withTimeout<T>(promise: Promise<T>, ms = CHECK_TIMEOUT_MS): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => {
      const t = setTimeout(() => reject(new Error(`Zaman aşımı (${ms / 1000}s)`)), ms);
      // Sunucuyu ayakta tutmasın
      if (typeof t.unref === 'function') t.unref();
    }),
  ]);
}

function errMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Kontrolü çalıştırıp süreyi ölçer; hata → down. */
async function runCheck(
  key: string,
  label: string,
  fn: () => Promise<{ status?: HealthStatus; message: string }>,
): Promise<HealthCheck> {
  const start = Date.now();
  try {
    const result = await withTimeout(fn());
    return {
      key,
      label,
      status: result.status ?? 'ok',
      latencyMs: Date.now() - start,
      message: result.message,
    };
  } catch (err) {
    return { key, label, status: 'down', latencyMs: Date.now() - start, message: errMessage(err) };
  }
}

// ─── Canlı servis kontrolleri ─────────────────────────────────────────────────

async function checkDatabase() {
  await prisma.$queryRaw`SELECT 1`;
  return { message: 'Bağlantı ve sorgu başarılı' };
}

async function checkStripe() {
  if (!isStripeConfigured()) {
    return { status: 'unconfigured' as const, message: 'STRIPE_SECRET_KEY tanımlı değil' };
  }
  await getStripe().balance.retrieve();
  return { message: 'API anahtarı geçerli, Stripe erişilebilir' };
}

function checkPaymentProvider() {
  const provider = getSelectedPaymentProviderName();
  if (provider === 'stripe') {
    return Promise.resolve(
      isStripeConfigured()
        ? { message: 'Stripe seçili ve API anahtarı tanımlı' }
        : { status: 'unconfigured' as const, message: 'Stripe seçili ama STRIPE_SECRET_KEY tanımlı değil' },
    );
  }

  if (provider === 'iyzico') {
    try {
      getIyzicoConfig();
      return Promise.resolve({ message: 'iyzico seçili ve API anahtarları tanımlı' });
    } catch {
      return Promise.resolve({ status: 'unconfigured' as const, message: 'iyzico seçili ama env ayarları eksik' });
    }
  }

  try {
    getTamiConfig();
    return Promise.resolve({ message: 'Tami seçili ve gerekli env ayarları tanımlı' });
  } catch {
    return Promise.resolve({ status: 'unconfigured' as const, message: 'Tami seçili ama env ayarları eksik' });
  }
}

async function checkResend() {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    return { status: 'unconfigured' as const, message: 'RESEND_API_KEY tanımlı değil' };
  }
  // Boş POST /emails: mail GÖNDERMEZ — geçerli anahtar doğrulama hatası (422) döner,
  // geçersiz anahtar 401 döner. "Yalnızca gönderim" yetkili anahtarlarla da çalışır
  // (GET /domains öyle anahtarlarda 401 verdiği için kullanılamıyor).
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: '{}',
    signal: AbortSignal.timeout(CHECK_TIMEOUT_MS - 500),
  });
  if (res.status === 401 || res.status === 403) {
    return { status: 'down' as const, message: `API anahtarı geçersiz (HTTP ${res.status})` };
  }
  if (res.status >= 500) {
    return { status: 'down' as const, message: `Resend hata döndü (HTTP ${res.status})` };
  }
  return { message: 'API anahtarı geçerli, Resend erişilebilir' };
}

async function checkR2() {
  const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET } = process.env;
  if (!R2_ACCOUNT_ID || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY || !R2_BUCKET) {
    return {
      status: 'unconfigured' as const,
      message: 'R2 env değişkenleri eksik (yerel diske yükleniyor)',
    };
  }
  const s3 = new S3Client({
    region: 'auto',
    endpoint: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY },
  });
  try {
    await s3.send(new HeadBucketCommand({ Bucket: R2_BUCKET }));
    return { message: `Bucket "${R2_BUCKET}" erişilebilir` };
  } finally {
    s3.destroy();
  }
}

function checkGooglePlaces() {
  const configured = Boolean(process.env.GOOGLE_PLACES_API_KEY);
  return Promise.resolve(
    configured
      ? { message: 'API anahtarı tanımlı (canlı test ücretli olduğu için atlanıyor)' }
      : { status: 'unconfigured' as const, message: 'GOOGLE_PLACES_API_KEY tanımlı değil' },
  );
}

// ─── Public status sayfaları (statuspage.io v2 JSON) ─────────────────────────

/** statuspage.io indicator → bizim status. none=ok, minor=degraded, major/critical=down */
async function checkStatusPage(url: string) {
  const res = await fetch(url, { signal: AbortSignal.timeout(CHECK_TIMEOUT_MS - 500) });
  if (!res.ok) throw new Error(`Durum sayfası okunamadı (HTTP ${res.status})`);
  const json = (await res.json()) as {
    status?: { indicator?: string; description?: string };
  };
  const indicator = json.status?.indicator ?? 'none';
  const description = json.status?.description ?? 'Bilinmiyor';
  const status: HealthStatus =
    indicator === 'none' ? 'ok' : indicator === 'minor' ? 'degraded' : 'down';
  return { status, message: description };
}

// ─── Toplu rapor ─────────────────────────────────────────────────────────────

export async function getSystemHealth() {
  const checks = await Promise.all([
    runCheck('database', 'Veritabanı (Neon)', checkDatabase),
    runCheck('payment-provider', 'Ödeme Sağlayıcısı', checkPaymentProvider),
    runCheck('stripe', 'Ödeme (Stripe)', checkStripe),
    runCheck('email', 'E-posta (Resend)', checkResend),
    runCheck('storage', 'Dosya Depolama (Cloudflare R2)', checkR2),
    runCheck('places', 'Google Places', checkGooglePlaces),
    runCheck('vercel', 'Vercel (web + admin)', () =>
      checkStatusPage('https://www.vercel-status.com/api/v2/status.json'),
    ),
    runCheck('cloudflare', 'Cloudflare (genel durum)', () =>
      checkStatusPage('https://www.cloudflarestatus.com/api/v2/status.json'),
    ),
  ]);

  return {
    checkedAt: new Date().toISOString(),
    api: {
      label: 'API (Railway)',
      uptimeSec: Math.round(process.uptime()),
      node: process.version,
      env: process.env.NODE_ENV ?? 'development',
      paymentProvider: getSelectedPaymentProviderName(),
    },
    checks,
  };
}
