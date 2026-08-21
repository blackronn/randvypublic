import { Router } from 'express';
import { prisma } from '@appointly/database';
import {
  SubscriptionStatus,
  PaymentMethod,
  PaymentStatus,
  PaymentProvider,
  SubscriptionSource,
  type SubscriptionPlan,
} from '@prisma/client';
import { applePlanForProduct } from '../../lib/payment/apple-app-store.js';
import { timingSafeEqual } from 'node:crypto';
import { isProductionRuntime as detectProductionRuntime } from '../../utils/runtime-env.js';

export const revenueCatWebhookRouter = Router();

/**
 * RevenueCat Webhook
 *
 * RevenueCat, Apple ve Google Play sunucu bildirimlerini bizim adımıza alıp normalize
 * ederek buraya yollar. Yenileme / iptal / iade / deneme dönüşümü gibi
 * olaylar böylece uygulama açılmasa da veritabanına yansır.
 *
 * Güvenlik: RC panelinde tanımlanan Authorization header değeri ile
 * REVENUECAT_WEBHOOK_SECRET karşılaştırılır. Eşleşmezse 401.
 */

type RevenueCatEvent = {
  type: string;
  id?: string;
  app_user_id?: string;
  original_app_user_id?: string;
  product_id?: string;
  entitlement_ids?: string[] | null;
  period_type?: string;
  purchased_at_ms?: number;
  expiration_at_ms?: number | null;
  store?: string;
  environment?: string;
  /** Mağaza para biriminde gerçekte ödenen tutar */
  price_in_purchased_currency?: number | null;
  currency?: string | null;
  transaction_id?: string | null;
  original_transaction_id?: string | null;
  is_trial_period?: boolean;
  cancel_reason?: string | null;
};

/** Aboneliği aktif/uzatılmış sayan olaylar */
const ACTIVATING_EVENTS = new Set([
  'INITIAL_PURCHASE',
  'RENEWAL',
  'UNCANCELLATION',
  'PRODUCT_CHANGE',
  'NON_RENEWING_PURCHASE',
]);

/** Erişimi sonlandıran olaylar */
const TERMINATING_EVENTS = new Set(['EXPIRATION']);

function safeSecretEquals(received: string | undefined, expected: string): boolean {
  if (!received) return false;
  const left = Buffer.from(received);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function planForProduct(productId?: string): SubscriptionPlan | null {
  if (!productId) return null;
  try {
    return applePlanForProduct(productId) as SubscriptionPlan;
  } catch {
    return null;
  }
}

function storeSource(store?: string): {
  source: SubscriptionSource;
  provider: PaymentProvider;
} | null {
  const normalized = store?.toUpperCase();
  if (normalized === 'APP_STORE' || normalized === 'MAC_APP_STORE') {
    return { source: SubscriptionSource.APPLE, provider: PaymentProvider.APPLE };
  }
  if (normalized === 'PLAY_STORE') {
    return { source: SubscriptionSource.GOOGLE_PLAY, provider: PaymentProvider.GOOGLE_PLAY };
  }
  return null;
}

revenueCatWebhookRouter.post('/', async (req, res) => {
  const secret = process.env.REVENUECAT_WEBHOOK_SECRET;
  if (!secret) {
    console.error('[rc-webhook] REVENUECAT_WEBHOOK_SECRET ayarlanmamış');
    res.status(503).json({ error: 'Webhook yapılandırılmamış' });
    return;
  }
  if (!safeSecretEquals(req.headers.authorization, secret)) {
    console.warn('[rc-webhook] Geçersiz Authorization header');
    res.status(401).json({ error: 'Yetkisiz' });
    return;
  }

  const event = (req.body as { event?: RevenueCatEvent })?.event;
  if (!event?.type) {
    res.status(400).json({ error: 'Geçersiz payload' });
    return;
  }

  console.log('[rc-webhook] Event:', event.type, 'user:', event.app_user_id);

  // RC panelinden gönderilen test olayı — doğrulama için 200 dönmeli
  if (event.type === 'TEST') {
    res.json({ received: true, test: true });
    return;
  }

  const isProductionRuntime = detectProductionRuntime();
  const eventEnvironment = event.environment?.trim().toUpperCase();
  if (isProductionRuntime && eventEnvironment !== 'PRODUCTION') {
    // Production'da yalnizca acikca PRODUCTION olarak isaretlenen olaylar state
    // degistirebilir. SANDBOX (ve environment bilgisi eksik) olaylar 2xx ile
    // yutulur; boylece RevenueCat gereksiz retry yapmaz ve test satin alimlari
    // gercek abonelik/erisim acamaz veya kapatamaz.
    console.warn('[rc-webhook] Production disi mağaza olayi atlandi:', event.environment);
    res.json({ received: true, ignored: 'non_production_environment' });
    return;
  }

  try {
    // app_user_id = businessId (mobil SDK bu şekilde yapılandırılıyor)
    const businessId = event.app_user_id;
    if (!businessId || !isUuid(businessId)) {
      console.warn('[rc-webhook] Gecerli app_user_id yok, atlandi');
      res.json({ received: true });
      return;
    }

    const subscription = await prisma.subscription.findUnique({
      where: { businessId },
    });

    if (ACTIVATING_EVENTS.has(event.type)) {
      const store = storeSource(event.store);
      if (!store) {
        console.warn('[rc-webhook] Desteklenmeyen mağaza:', event.store);
        res.json({ received: true, ignored: 'unsupported_store' });
        return;
      }
      if (
        subscription
        && subscription.source !== store.source
        && subscription.status !== SubscriptionStatus.EXPIRED
        && subscription.endDate > new Date()
      ) {
        console.error('[rc-webhook] Kaynak cakismasi, mağaza olayi uygulanmadi:', businessId, subscription.source);
        res.json({ received: true, ignored: 'active_other_source' });
        return;
      }
      const plan = planForProduct(event.product_id);
      if (!plan) {
        console.warn('[rc-webhook] Bilinmeyen ürün:', event.product_id);
        res.json({ received: true });
        return;
      }

      const purchasedAt = event.purchased_at_ms ? new Date(event.purchased_at_ms) : new Date();
      const expiresAt = event.expiration_at_ms ? new Date(event.expiration_at_ms) : null;
      if (!expiresAt) {
        console.warn('[rc-webhook] expiration_at_ms yok, atlandı');
        res.json({ received: true });
        return;
      }

      // Gerçekte ödenen tutar (deneme döneminde 0 gelir)
      const paidAmount = event.price_in_purchased_currency ?? 0;
      const currency = (event.currency ?? 'TRY').toLowerCase();
      const transactionId = event.transaction_id ?? event.id ?? null;
      const subscriptionStatus =
        event.is_trial_period || event.period_type?.toUpperCase() === 'TRIAL'
          ? SubscriptionStatus.TRIALING
          : SubscriptionStatus.ACTIVE;

      const updated = subscription
        ? await prisma.subscription.update({
          where: { businessId },
          data: {
            plan,
            status: subscriptionStatus,
            startDate: subscription.startDate < purchasedAt ? subscription.startDate : purchasedAt,
            // Gecikmis/tekrar oynatilmis eski webhook aktif sureyi kisaltmasin.
            endDate: subscription.endDate > expiresAt ? subscription.endDate : expiresAt,
            price: paidAmount,
            isRecurring: true,
            source: store.source,
            cancelledAt: null,
          },
        })
        : await prisma.subscription.create({
          data: {
            businessId,
            plan,
            status: subscriptionStatus,
            startDate: purchasedAt,
            endDate: expiresAt,
            price: paidAmount,
            isRecurring: true,
            source: store.source,
          },
        });

      // Ödeme kaydı — aynı transaction ikinci kez gelirse oluşturma (idempotency)
      if (transactionId) {
        const existing = await prisma.payment.findUnique({
          where: {
            provider_providerPaymentId: {
              provider: store.provider,
              providerPaymentId: transactionId,
            },
          },
        });
        if (!existing) {
          await prisma.payment.create({
            data: {
              subscriptionId: updated.id,
              provider: store.provider,
              providerPaymentId: transactionId,
              amount: paidAmount,
              currency,
              method: PaymentMethod.CARD,
              status: PaymentStatus.SUCCESS,
              paidAt: purchasedAt,
              metadata: {
                source: 'revenuecat',
                eventType: event.type,
                productId: event.product_id ?? null,
                periodType: event.period_type ?? null,
                isTrial: event.is_trial_period ?? false,
                environment: event.environment ?? null,
                store: event.store ?? null,
                originalTransactionId: event.original_transaction_id ?? null,
              },
            },
          });
        }
      }

      await prisma.business.update({ where: { id: businessId }, data: { isActive: true } });
      console.log('[rc-webhook] Abonelik aktif/uzatıldı:', businessId, plan, expiresAt.toISOString());
      res.json({ received: true });
      return;
    }

    if (TERMINATING_EVENTS.has(event.type)) {
      const store = storeSource(event.store);
      if (store && subscription?.source === store.source) {
        const eventExpiration = event.expiration_at_ms
          ? new Date(event.expiration_at_ms)
          : null;
        if (!eventExpiration || subscription.endDate > eventExpiration) {
          // Daha yeni bir renewal veritabanina uygulanmis; eski EXPIRATION olayi
          // gecerli aboneligi kapatamaz.
          res.json({ received: true, ignored: 'stale_expiration' });
          return;
        }
        await prisma.subscription.update({
          where: { businessId },
          data: { status: SubscriptionStatus.EXPIRED, isRecurring: false },
        });
        await prisma.business.update({ where: { id: businessId }, data: { isActive: false } });
        console.log('[rc-webhook] Abonelik sona erdi:', businessId);
      }
      res.json({ received: true });
      return;
    }

    if (event.type === 'CANCELLATION') {
      // Otomatik yenileme kapatıldı — dönem sonuna kadar erişim SÜRER.
      const store = storeSource(event.store);
      if (store && subscription?.source === store.source) {
        await prisma.subscription.update({
          where: { businessId },
          data: {
            status: SubscriptionStatus.CANCELLED,
            isRecurring: false,
            cancelledAt: new Date(),
          },
        });
        console.log('[rc-webhook] Yenileme iptal edildi (dönem sonuna kadar aktif):', businessId);
      }
      res.json({ received: true });
      return;
    }

    if (event.type === 'BILLING_ISSUE') {
      // Ödeme alınamadı. Apple tekrar deneyecek; erişimi hemen kesmiyoruz,
      // süre dolarsa EXPIRATION olayı gelir ve orada kapatılır.
      console.warn('[rc-webhook] Ödeme sorunu:', businessId);
      res.json({ received: true });
      return;
    }

    console.log('[rc-webhook] İşlenmeyen event tipi:', event.type);
    res.json({ received: true });
  } catch (err) {
    console.error('[rc-webhook] İşlem hatası:', err);
    // 5xx dönersek RevenueCat tekrar dener — bu istenen davranış.
    res.status(500).json({ error: 'İşlenemedi' });
  }
});
