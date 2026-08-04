import { Router, type Response } from 'express';
import { PaymentProvider as PrismaPaymentProvider, Prisma } from '@prisma/client';
import { prisma } from '@appointly/database';
import { asyncHandler } from '../../utils/errors.js';
import { IyzicoPaymentProvider } from '../../lib/payment/iyzico.provider.js';
import { getTrustedApiBaseUrl } from '../../utils/public-url.js';
import { verifySubscriptionReturnState } from './subscription-return-state.js';

export const subscriptionCheckoutRouter = Router();

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

export function isValidInvoiceIdentity(type: string, value: string) {
  if (type === 'TCKN') return /^[1-9]\d{10}$/.test(value);
  if (type === 'VKN') return /^\d{10}$/.test(value);
  return false;
}

function setCheckoutHeaders(res: Response) {
  // Bu sayfalarda yalnizca bizim kucuk fatura formumuz ve iyzico'nun imzali
  // API yanitindan gelen form scripti calisir. Gevsek CSP uygulamanin geri
  // kalanina degil bu tek kullanimlik odeme dokumanina ozeldir.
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
}

function pageShell(content: string, script = '') {
  return `<!doctype html>
<html lang="tr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <meta name="referrer" content="no-referrer" />
  <title>Randvy Güvenli Ödeme</title>
  <style>
    *{box-sizing:border-box}body{margin:0;background:#f5f7f7;color:#122b2d;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
    main{width:min(100%,720px);margin:0 auto;padding:20px 12px 40px}.brand{padding:10px 4px 18px;text-align:center;font-size:18px;font-weight:800;color:#08745f}
    .shell{min-height:320px;border:1px solid #dfe8e6;border-radius:18px;background:#fff;padding:18px;box-shadow:0 14px 40px rgba(11,55,48,.08)}
    .title{margin:0;font-size:20px}.description{margin:8px 0 20px;color:#526766;font-size:14px;line-height:1.55}.choice{display:flex;align-items:flex-start;gap:10px;padding:14px;border:1px solid #dfe8e6;border-radius:12px;background:#f8fbfa;cursor:pointer}.choice input{width:18px;height:18px;margin:1px 0 0;accent-color:#08745f}.choice strong{display:block;font-size:14px}.choice span{display:block;margin-top:3px;color:#637674;font-size:12px;line-height:1.45}
    .fields{margin-top:14px;padding:14px;border:1px solid #dfe8e6;border-radius:12px}.fields[hidden]{display:none}.field{display:block;margin-bottom:12px}.field:last-child{margin-bottom:0}.field span{display:block;margin-bottom:6px;font-size:13px;font-weight:700}.field select,.field input{width:100%;min-height:44px;padding:10px 12px;border:1px solid #cbd9d6;border-radius:9px;background:#fff;color:#122b2d;font:inherit;outline:none}.field select:focus,.field input:focus{border-color:#08745f;box-shadow:0 0 0 3px rgba(8,116,95,.13)}.error{margin:0 0 14px;padding:11px 12px;border:1px solid #fecaca;border-radius:9px;background:#fef2f2;color:#b91c1c;font-size:13px}.button{width:100%;min-height:48px;margin-top:18px;border:0;border-radius:10px;background:#08745f;color:#fff;font-size:15px;font-weight:800;cursor:pointer}.button:active{transform:translateY(1px)}.privacy{margin:12px 2px 0;color:#71817f;font-size:11px;line-height:1.45}
  </style>
</head>
<body>
  <main>
    <div class="brand">Randvy Güvenli Abonelik Ödemesi</div>
    ${content}
  </main>
  ${script}
</body>
</html>`;
}

function renderIyzicoCheckout(checkoutFormContent: string) {
  return pageShell(
    '<div class="shell"><div id="iyzipay-checkout-form" class="responsive"></div></div>',
    checkoutFormContent,
  );
}

export function renderIyzicoInvoiceOptions(state: string, errorMessage?: string) {
  const safeState = escapeHtml(state);
  const error = errorMessage ? `<div class="error" role="alert">${escapeHtml(errorMessage)}</div>` : '';
  return pageShell(`
    <div class="shell">
      <h1 class="title">Fatura bilgileri</h1>
      <p class="description">Ödemeye geçmeden önce faturada kullanılacak bilgiyi seç.</p>
      ${error}
      <form method="post" action="/api/subscription-checkout/iyzico" autocomplete="off">
        <input type="hidden" name="state" value="${safeState}" />
        <label class="choice" for="use-invoice-identity">
          <input id="use-invoice-identity" type="checkbox" name="useInvoiceIdentity" value="true" />
          <span>
            <strong>Fatura için TCKN veya VKN kullanmak istiyorum</strong>
            <span>Seçtiğinde kimlik veya vergi numarası alanı açılır.</span>
          </span>
        </label>
        <div id="invoice-fields" class="fields" hidden>
          <label class="field">
            <span>Belge türü</span>
            <select id="identity-type" name="identityType">
              <option value="TCKN">TCKN</option>
              <option value="VKN">VKN</option>
            </select>
          </label>
          <label class="field">
            <span id="identity-label">T.C. kimlik numarası</span>
            <input id="identity-number" name="identityNumber" inputmode="numeric" pattern="[0-9]*" maxlength="11" placeholder="11 haneli TCKN" />
          </label>
        </div>
        <button class="button" type="submit">Ödemeye Devam Et</button>
        <p class="privacy">Bu bilgi yalnızca ödeme ve faturalandırma amacıyla iyzico'ya iletilir.</p>
      </form>
    </div>
  `, `
    <script>
      (function () {
        var checkbox = document.getElementById('use-invoice-identity');
        var fields = document.getElementById('invoice-fields');
        var type = document.getElementById('identity-type');
        var input = document.getElementById('identity-number');
        var label = document.getElementById('identity-label');
        function syncType() {
          var isVkn = type.value === 'VKN';
          input.maxLength = isVkn ? 10 : 11;
          input.placeholder = isVkn ? '10 haneli VKN' : '11 haneli TCKN';
          label.textContent = isVkn ? 'Vergi kimlik numarası' : 'T.C. kimlik numarası';
          input.value = '';
        }
        checkbox.addEventListener('change', function () {
          fields.hidden = !checkbox.checked;
          input.required = checkbox.checked;
          if (checkbox.checked) input.focus();
        });
        type.addEventListener('change', syncType);
      }());
    </script>
  `);
}

async function activeIyzicoAttempt(state: string) {
  const decoded = verifySubscriptionReturnState(state);
  const attempt = await prisma.paymentAttempt.findUnique({ where: { id: decoded.attemptId } });
  if (
    !attempt
    || attempt.provider !== PrismaPaymentProvider.IYZICO
    || attempt.status !== 'PENDING'
    || attempt.expiresAt <= new Date()
  ) {
    return null;
  }
  return { decoded, attempt };
}

subscriptionCheckoutRouter.get(
  '/iyzico',
  asyncHandler(async (req, res) => {
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    if (!state) {
      res.status(400).send('Eksik odeme state bilgisi');
      return;
    }

    const active = await activeIyzicoAttempt(state);
    if (!active) {
      res.status(410).send('Odeme oturumunun suresi dolmus veya daha once tamamlanmis');
      return;
    }
    const { attempt } = active;

    setCheckoutHeaders(res);
    if (req.query.ready !== '1') {
      res.type('html').send(renderIyzicoInvoiceOptions(state));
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

    res.type('html').send(renderIyzicoCheckout(checkoutFormContent));
  }),
);

subscriptionCheckoutRouter.post(
  '/iyzico',
  asyncHandler(async (req, res) => {
    const state = typeof req.body.state === 'string' ? req.body.state : '';
    if (!state) {
      res.status(400).send('Eksik odeme state bilgisi');
      return;
    }

    const active = await activeIyzicoAttempt(state);
    if (!active) {
      res.status(410).send('Odeme oturumunun suresi dolmus veya daha once tamamlanmis');
      return;
    }

    const useInvoiceIdentity = req.body.useInvoiceIdentity === 'true';
    if (!useInvoiceIdentity) {
      res.redirect(303, `/api/subscription-checkout/iyzico?state=${encodeURIComponent(state)}&ready=1`);
      return;
    }

    const identityType = req.body.identityType === 'VKN' ? 'VKN' : 'TCKN';
    const identityNumber = typeof req.body.identityNumber === 'string'
      ? req.body.identityNumber.trim().replace(/\s+/g, '')
      : '';
    if (!isValidInvoiceIdentity(identityType, identityNumber)) {
      setCheckoutHeaders(res);
      res.status(422).type('html').send(renderIyzicoInvoiceOptions(
        state,
        identityType === 'VKN'
          ? 'VKN 10 rakamdan oluşmalıdır.'
          : 'TCKN 11 rakamdan oluşmalı ve sıfırla başlamamalıdır.',
      ));
      return;
    }

    const { decoded, attempt } = active;
    const business = await prisma.business.findUnique({
      where: { id: attempt.businessId },
      include: {
        owner: { select: { email: true, firstName: true, lastName: true } },
        address: { select: { street: true, city: true, country: true, postalCode: true } },
      },
    });
    if (!business?.owner || !business.address) {
      setCheckoutHeaders(res);
      res.status(422).type('html').send(renderIyzicoInvoiceOptions(
        state,
        'Ödeme için işletme sahibi ve adres bilgilerini tamamlayın.',
      ));
      return;
    }

    try {
      const checkout = await new IyzicoPaymentProvider().createCheckout({
        businessId: business.id,
        plan: attempt.plan,
        orderId: attempt.id,
        amountKurus: attempt.amountKurus,
        currency: attempt.currency,
        successUrl: `${getTrustedApiBaseUrl()}/api/subscription-return/iyzico?state=${encodeURIComponent(state)}`,
        cancelUrl: decoded.returnTarget,
        customerEmail: business.owner.email,
        customerPhone: business.phone ?? undefined,
        customerFirstName: business.owner.firstName,
        customerLastName: business.owner.lastName,
        customerIdentityNumber: identityNumber,
        customerIp: req.ip ?? req.socket.remoteAddress ?? '127.0.0.1',
        billingAddress: {
          address: business.address.street,
          city: business.address.city,
          country: business.address.country,
          zipCode: business.address.postalCode ?? undefined,
        },
        billingType: 'recurring',
      });
      if (!checkout.checkoutContent) {
        throw new Error('iyzico checkout formu donmedi');
      }

      await prisma.paymentAttempt.update({
        where: { id: attempt.id },
        data: {
          externalOrderId: checkout.externalId,
          ...(checkout.expiresAt ? { expiresAt: checkout.expiresAt } : {}),
          providerPayload: {
            ...(checkout.metadata ?? {}),
            checkoutFormContent: checkout.checkoutContent,
            invoiceIdentityConfigured: true,
            invoiceIdentityType: identityType,
          } satisfies Prisma.InputJsonValue,
        },
      });
    } catch (error) {
      console.error('[iyzico-checkout] Fatura bilgisiyle form olusturulamadi:', {
        attemptId: attempt.id,
        message: error instanceof Error ? error.message : 'unknown_error',
      });
      setCheckoutHeaders(res);
      res.status(502).type('html').send(renderIyzicoInvoiceOptions(
        state,
        'Fatura bilgileri uygulanamadı. Lütfen tekrar deneyin.',
      ));
      return;
    }

    res.redirect(303, `/api/subscription-checkout/iyzico?state=${encodeURIComponent(state)}&ready=1`);
  }),
);
