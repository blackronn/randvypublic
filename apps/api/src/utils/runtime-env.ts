/**
 * Calisma ortami tespiti — TEK yetkili kaynak.
 *
 * NEDEN: Dockerfile NODE_ENV=production set ediyor ama Railway'in servis
 * degiskenleri imajdaki ENV'i ezer. .env.example'daki NODE_ENV=development
 * Railway'e kopyalaninca uretim sureci kendini "development" sandi:
 * iyzico checkout adresi http://localhost:4000 olarak uretildi (odeme
 * basliyamadi), beklenmeyen hatalarin ham mesaji disari sizdi ve odeme
 * donus adresi allowlist'i localhost/exp:// kabul etti.
 *
 * Bu yuzden uretim karari yalnizca NODE_ENV'e birakilmaz: Railway'in
 * kendi inject ettigi degiskenlerden biri varsa surec URETIMDIR. Yanlis
 * tarafa dusulecekse guvenli tarafa (uretim) dusulur — fail-closed.
 */
/** Surec Railway konteynerinde mi calisiyor (Railway'in inject ettigi degiskenler). */
export function isRailwayRuntime(): boolean {
  return Boolean(
    process.env.RAILWAY_PROJECT_ID
    || process.env.RAILWAY_SERVICE_ID
    || process.env.RAILWAY_PUBLIC_DOMAIN
    || process.env.RAILWAY_ENVIRONMENT_NAME,
  );
}

export function isProductionRuntime(): boolean {
  const nodeEnv = process.env.NODE_ENV?.trim().toLowerCase();
  if (nodeEnv === 'production') return true;
  // Railway'deki tek ortam uretim; oraya deploy edilen surec ne derse desin
  // uretim kurallariyla calisir.
  return isRailwayRuntime();
}

/** Uretim API'sinin bilinen adresi — Railway domain'i okunamazsa son care. */
export const PRODUCTION_API_URL = 'https://randvyapi-production.up.railway.app';
