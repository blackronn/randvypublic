/**
 * Stripe Checkout dönüş HTML proxy.
 *
 * Stripe success_url/cancel_url için HTTPS bekler ama mobile app
 * deep link (exp://, appointly://) kullanır. Bu endpoint Stripe'in
 * vereceği HTTPS URL'i mobile'a yönlendiren ara katman.
 *
 * Akış:
 *  1. Mobile checkout başlatır → backend Stripe'e
 *     success_url=`https://api/api/subscription-return/success?app_url=exp://...&session_id={CHECKOUT_SESSION_ID}`
 *     verir
 *  2. Stripe ödeme sonrası tarayıcıyı bu URL'e yönlendirir
 *  3. Bu endpoint HTML render eder, JS ile `app_url + session_id`'i çağırır
 *     → telefonda mobile app açılır, deep link yakalanır
 *
 * GÜVENLİK: app_url kullanıcı-kontrollü query parametresidir. Doğrulanmadan
 * HTML'e gömülürse reflected XSS + open redirect oluşur. Bu yüzden:
 *  - Yalnızca beklenen deep-link şemalarına / randvy.com HTTPS adreslerine izin
 *    verilir (open redirect + javascript: engellenir).
 *  - Tüm interpolasyonlar HTML/script bağlamına göre kaçışlanır.
 */
import { Router, type NextFunction, type Request, type Response } from 'express';
import { buildSubscriptionPurchaseService } from '../subscriptions/subscription-purchase.routes.js';
import { verifySubscriptionReturnState } from '../subscriptions/subscription-return-state.js';
import { isProductionRuntime } from '../../utils/runtime-env.js';

export const subscriptionReturnRouter = Router();

// İzinli deep-link şemaları (mobil) — Expo Go (exp://), Expo dev client (exp+...),
// prod custom scheme'ler (appointly://, randvy://).
const ALLOWED_SCHEME_PREFIXES = ['appointly://', 'randvy://'];

function isAllowedAppUrl(raw: string): boolean {
  const url = raw.trim();
  const lower = url.toLowerCase();
  if (ALLOWED_SCHEME_PREFIXES.some((p) => lower.startsWith(p))) return true;
  if (
    !isProductionRuntime()
    && (lower.startsWith('exp://') || lower.startsWith('exp+'))
  ) return true;
  // HTTPS yalnızca randvy.com (ve alt alan adları) için; localhost dev'e izin.
  try {
    const parsed = new URL(url);
    if (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'randvy.com' || parsed.hostname.endsWith('.randvy.com'))
    ) {
      return true;
    }
    if (
      !isProductionRuntime() &&
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true;
    }
  } catch {
    // geçersiz URL → izin verme
  }
  return false;
}

function escapeHtml(s: string): string {
  return s
    .split('&').join('&amp;')
    .split('<').join('&lt;')
    .split('>').join('&gt;')
    .split('"').join('&quot;')
    .split("'").join('&#39;');
}

// <script> bloğuna güvenli gömme: </script> breakout'u ve JS satır ayırıcılarını
// kaçışla. split/join + fromCharCode ile — kaynak kodda ASCII-dışı karakter yok.
function toScriptSafeJson(s: string): string {
  const lineSep = String.fromCharCode(0x2028);
  const paraSep = String.fromCharCode(0x2029);
  return JSON.stringify(s)
    .split('<').join('\\u003c')
    .split('>').join('\\u003e')
    .split('&').join('\\u0026')
    .split(lineSep).join('\\u2028')
    .split(paraSep).join('\\u2029');
}

function renderRedirectHtml(deepLink: string, label: 'success' | 'cancel', message: string): string {
  const hrefSafe = escapeHtml(deepLink);
  const messageSafe = escapeHtml(message);
  const deepLinkJs = toScriptSafeJson(deepLink);
  return `<!DOCTYPE html>
<html lang="tr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${label === 'success' ? 'Ödeme Başarılı' : 'İşlem İptal Edildi'}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      background: linear-gradient(135deg, #00535b 0%, #007488 100%);
      color: white;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 20px;
    }
    .card {
      max-width: 360px;
      width: 100%;
      background: rgba(255,255,255,0.1);
      backdrop-filter: blur(20px);
      border: 1px solid rgba(255,255,255,0.2);
      border-radius: 16px;
      padding: 32px 24px;
      text-align: center;
    }
    .icon { font-size: 56px; margin-bottom: 20px; }
    h1 { font-size: 22px; margin-bottom: 12px; font-weight: 700; }
    p { font-size: 15px; opacity: 0.85; line-height: 1.5; margin-bottom: 24px; }
    .btn {
      display: inline-block;
      background: white;
      color: #00535b;
      padding: 12px 24px;
      border-radius: 10px;
      text-decoration: none;
      font-weight: 600;
      font-size: 15px;
    }
    .hint { margin-top: 16px; font-size: 12px; opacity: 0.7; }
  </style>
</head>
<body>
  <div class="card">
    <div class="icon">${label === 'success' ? '✅' : '↩️'}</div>
    <h1>${label === 'success' ? 'Ödeme Başarılı' : 'İşlem İptal Edildi'}</h1>
    <p>${messageSafe}</p>
    <a href="${hrefSafe}" target="_top" class="btn">Randvy'ye Dön</a>
    <p class="hint">Otomatik olarak Randvy'ye dönülmezse butona dokun.</p>
  </div>
  <script>
    // iyzico callback'i bir iframe icinde acabilir. Bu durumda yalnizca iframe'i
    // degil, kullanicinin gordugu ana pencereyi Randvy'ye yonlendir.
    setTimeout(function() {
      var targetWindow = window.top && window.top !== window ? window.top : window;
      targetWindow.location.replace(${deepLinkJs});
    }, 800);
  </script>
</body>
</html>`;
}

function preparePaymentReturnDocument(res: Response) {
  // Helmet'in genel X-Frame-Options/CSP ayarlari callback dokumaninin iyzico
  // iframe'inde acilmasini ve inline top-level yonlendirmeyi engellemesin.
  // Bu gevseklik yalnizca tek kullanimlik, imzali odeme donus dokumanina aittir.
  res.removeHeader('X-Frame-Options');
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('Cross-Origin-Opener-Policy', 'unsafe-none');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'self' https://iyzipay.com https://*.iyzipay.com https://*.iyzico.com",
  );
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
}

function appendQueryParams(target: string, params: Record<string, string>) {
  if (/^(randvy|appointly|exp):/i.test(target) || /^exp\+/i.test(target)) {
    const separator = target.includes('?') ? '&' : '?';
    const query = new URLSearchParams(params).toString();
    return `${target}${separator}${query}`;
  }

  const url = new URL(target);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }
  return url.toString();
}

async function handleHostedPaymentReturn(
  req: Request,
  res: Response,
  next: NextFunction,
  callbackToken?: string,
) {
  try {
    const state = req.query.state as string | undefined;
    if (!state) {
      res.status(400).send('Eksik state');
      return;
    }

    const decoded = verifySubscriptionReturnState(state);
    const purchaseService = buildSubscriptionPurchaseService();
    const result = await purchaseService.verifyAttempt({
      attemptId: decoded.attemptId,
      callbackToken,
    });
    const deepLink = appendQueryParams(decoded.returnTarget, {
      attempt_id: decoded.attemptId,
      payment_status: result.status,
    });

    preparePaymentReturnDocument(res);
    res.send(renderRedirectHtml(
      deepLink,
      result.status === 'paid' ? 'success' : 'cancel',
      result.status === 'paid'
        ? 'Odeme dogrulandi. Uygulamaya yonlendiriliyorsunuz.'
        : result.status === 'pending'
          ? 'Odeme sonucu bekleniyor. Uygulamada durum guncellenecek.'
          : 'Odeme tamamlanamadi. Uygulamaya geri yonlendiriliyorsunuz.',
    ));
  } catch (error) {
    next(error);
  }
}

subscriptionReturnRouter.get('/tami', async (req, res, next) => {
  await handleHostedPaymentReturn(req, res, next);
});

subscriptionReturnRouter.post('/iyzico', async (req, res, next) => {
  const token = typeof req.body?.token === 'string' ? req.body.token : undefined;
  if (!token) {
    res.status(400).send('Eksik iyzico token');
    return;
  }
  await handleHostedPaymentReturn(req, res, next, token);
});

subscriptionReturnRouter.get('/success', (req, res) => {
  const appUrl = req.query.app_url as string | undefined;
  const sessionId = req.query.session_id as string | undefined;

  if (!appUrl || !isAllowedAppUrl(appUrl)) {
    res.status(400).send('Geçersiz veya izin verilmeyen app_url');
    return;
  }

  // Mobile deep link'e session_id ekle
  const sep = appUrl.includes('?') ? '&' : '?';
  const deepLink = sessionId
    ? `${appUrl}${sep}session_id=${encodeURIComponent(sessionId)}`
    : appUrl;

  preparePaymentReturnDocument(res);
  res.send(renderRedirectHtml(
    deepLink,
    'success',
    'Aboneliğiniz aktifleştiriliyor. Birkaç saniye içinde uygulamaya yönlendiriliyorsunuz.',
  ));
});

subscriptionReturnRouter.get('/cancel', (req, res) => {
  const appUrl = req.query.app_url as string | undefined;

  if (!appUrl || !isAllowedAppUrl(appUrl)) {
    res.status(400).send('Geçersiz veya izin verilmeyen app_url');
    return;
  }

  preparePaymentReturnDocument(res);
  res.send(renderRedirectHtml(
    appUrl,
    'cancel',
    'Ödeme tamamlanmadı. Uygulamaya geri dönülüyor — istediğin zaman tekrar deneyebilirsin.',
  ));
});
