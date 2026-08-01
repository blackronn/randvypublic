import { Router } from 'express';
import { PaymentProvider } from '@prisma/client';
import { prisma } from '@appointly/database';
import { asyncHandler } from '../../utils/errors.js';
import { verifySubscriptionReturnState } from './subscription-return-state.js';

export const subscriptionCheckoutRouter = Router();

function renderIyzicoCheckout(checkoutFormContent: string) {
  return `<!doctype html>
<html lang="tr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <meta name="referrer" content="no-referrer" />
  <title>Randvy Guvenli Odeme</title>
  <style>
    *{box-sizing:border-box}body{margin:0;background:#f5f7f7;color:#122b2d;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
    main{width:min(100%,720px);margin:0 auto;padding:20px 12px 40px}.brand{padding:10px 4px 18px;text-align:center;font-size:18px;font-weight:800;color:#08745f}
    .shell{min-height:320px;border:1px solid #dfe8e6;border-radius:18px;background:#fff;padding:12px;box-shadow:0 14px 40px rgba(11,55,48,.08)}
  </style>
</head>
<body>
  <main>
    <div class="brand">Randvy · Guvenli Abonelik Odemesi</div>
    <div class="shell"><div id="iyzipay-checkout-form" class="responsive"></div></div>
  </main>
  ${checkoutFormContent}
</body>
</html>`;
}

subscriptionCheckoutRouter.get(
  '/iyzico',
  asyncHandler(async (req, res) => {
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    if (!state) {
      res.status(400).send('Eksik odeme state bilgisi');
      return;
    }

    const decoded = verifySubscriptionReturnState(state);
    const attempt = await prisma.paymentAttempt.findUnique({ where: { id: decoded.attemptId } });
    if (
      !attempt
      || attempt.provider !== PaymentProvider.IYZICO
      || attempt.status !== 'PENDING'
      || attempt.expiresAt <= new Date()
    ) {
      res.status(410).send('Odeme oturumunun suresi dolmus veya daha once tamamlanmis');
      return;
    }

    const payload = attempt.providerPayload && typeof attempt.providerPayload === 'object'
      ? attempt.providerPayload as Record<string, unknown>
      : null;
    const checkoutFormContent = typeof payload?.checkoutFormContent === 'string'
      ? payload.checkoutFormContent
      : '';
    if (!checkoutFormContent) {
      res.status(409).send('Odeme formu hazir degil');
      return;
    }

    // Bu sayfada yalnizca iyzico'nun imzali API yanitindan gelen form scripti
    // calisir. Gevsek CSP, uygulamanin geri kalanina degil bu tek kullanimlik
    // odeme dokumanina ozeldir.
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cross-Origin-Opener-Policy', 'unsafe-none');
    res.setHeader(
      'Content-Security-Policy',
      [
        "default-src 'none'",
        "script-src 'unsafe-inline' 'unsafe-eval' https://iyzipay.com https://*.iyzipay.com https://cdn.jsdelivr.net https://www.googletagmanager.com",
        "style-src 'unsafe-inline' https://*.iyzipay.com https://*.iyzico.com https://cdn.jsdelivr.net",
        'img-src data: blob: https:',
        'font-src data: https:',
        "connect-src https://iyzipay.com https://*.iyzipay.com https://*.iyzico.com https://*.sentry.io",
        'frame-src https://iyzipay.com https://*.iyzipay.com https://*.iyzico.com',
        "form-action 'self' https://iyzipay.com https://*.iyzipay.com https://*.iyzico.com",
        "worker-src 'self' blob:",
        "base-uri 'none'",
        "frame-ancestors 'self'",
      ].join('; '),
    );
    res.type('html').send(renderIyzicoCheckout(checkoutFormContent));
  }),
);
