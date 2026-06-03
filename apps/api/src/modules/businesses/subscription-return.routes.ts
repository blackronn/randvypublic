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
 */
import { Router } from 'express';

export const subscriptionReturnRouter = Router();

function renderRedirectHtml(deepLink: string, label: string, message: string): string {
  return `<!DOCTYPE html>
<html lang="tr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${label}</title>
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
    <p>${message}</p>
    <a href="${deepLink}" class="btn">Uygulamaya Dön</a>
    <p class="hint">Otomatik olarak uygulamaya dönülmezse butona dokun.</p>
  </div>
  <script>
    // Otomatik deep link'e atlatma
    setTimeout(function() {
      window.location.href = ${JSON.stringify(deepLink)};
    }, 300);
  </script>
</body>
</html>`;
}

subscriptionReturnRouter.get('/success', (req, res) => {
  const appUrl = req.query.app_url as string | undefined;
  const sessionId = req.query.session_id as string | undefined;

  if (!appUrl) {
    res.status(400).send('app_url query parameter is required');
    return;
  }

  // Mobile deep link'e session_id ekle
  const sep = appUrl.includes('?') ? '&' : '?';
  const deepLink = sessionId
    ? `${appUrl}${sep}session_id=${encodeURIComponent(sessionId)}`
    : appUrl;

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(renderRedirectHtml(
    deepLink,
    'success',
    'Aboneliğiniz aktifleştiriliyor. Birkaç saniye içinde uygulamaya yönlendiriliyorsunuz.',
  ));
});

subscriptionReturnRouter.get('/cancel', (req, res) => {
  const appUrl = req.query.app_url as string | undefined;

  if (!appUrl) {
    res.status(400).send('app_url query parameter is required');
    return;
  }

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(renderRedirectHtml(
    appUrl,
    'cancel',
    'Ödeme tamamlanmadı. Uygulamaya geri dönülüyor — istediğin zaman tekrar deneyebilirsin.',
  ));
});
