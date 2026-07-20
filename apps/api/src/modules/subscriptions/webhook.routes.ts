import { Router } from 'express';
import type Stripe from 'stripe';
import { prisma } from '@appointly/database';
import { SubscriptionStatus, PaymentMethod, PaymentStatus, PaymentProvider, SubscriptionSource } from '@prisma/client';
import { getStripe } from '../../lib/payment/stripe.client.js';

export const webhookRouter = Router();

webhookRouter.post('/', async (req, res) => {
  const sig = req.headers['stripe-signature'];
  const secret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!secret || !sig) {
    res.status(400).json({ error: 'Webhook secret eksik' });
    return;
  }

  let event: Stripe.Event;
  try {
    event = getStripe().webhooks.constructEvent(req.body as Buffer, sig, secret);
  } catch (err) {
    console.error('[webhook] İmza doğrulaması başarısız:', err);
    res.status(400).json({ error: 'Geçersiz imza' });
    return;
  }

  console.log('[webhook] Event:', event.type);

  try {
    switch (event.type) {
      case 'invoice.payment_succeeded': {
        const invoice = event.data.object as Stripe.Invoice;
        const stripeSubId = typeof invoice.subscription === 'string'
          ? invoice.subscription
          : invoice.subscription?.id;
        if (!stripeSubId) break;

        const sub = await prisma.subscription.findFirst({
          where: { stripeSubscriptionId: stripeSubId },
        });
        if (!sub) break;

        // Idempotency: aynı invoice'tan 2 kez kayıt eklenmesin
        const invoiceId = typeof invoice.id === 'string' ? invoice.id : null;
        if (invoiceId) {
          const dup = await prisma.payment.findFirst({
            where: { subscriptionId: sub.id, stripePaymentId: invoiceId },
          });
          if (dup) {
            console.log('[webhook] invoice tekrar:', invoiceId, '— atlandı');
            break;
          }
        }

        await prisma.payment.create({
          data: {
            subscriptionId: sub.id,
            provider: PaymentProvider.STRIPE,
            stripePaymentId: invoiceId ?? (invoice.payment_intent as string) ?? null,
            amount: (invoice.amount_paid ?? 0) / 100,
            currency: invoice.currency,
            method: PaymentMethod.CARD,
            status: PaymentStatus.SUCCESS,
            paidAt: new Date(),
          },
        });

        // KRITIK: endDate'i Stripe'ın yeni current_period_end'ine taşı.
        // Her ay 500₺ çekilince, kullanıcının erişim tarihi bir ay uzar.
        // Stripe'tan taze subscription verisi çekip kullanıyoruz.
        try {
          const stripeSubLive = await getStripe().subscriptions.retrieve(stripeSubId);
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const newEndDate = new Date((stripeSubLive as any).current_period_end * 1000);

          await prisma.subscription.update({
            where: { id: sub.id },
            data: {
              status: SubscriptionStatus.ACTIVE,
              source: SubscriptionSource.STRIPE,
              endDate: newEndDate,
            },
          });
        } catch (err) {
          // Stripe okunamazsa sadece status update et
          console.error('[webhook] Stripe sub retrieve hatası:', err);
          await prisma.subscription.update({
            where: { id: sub.id },
            data: { status: SubscriptionStatus.ACTIVE, source: SubscriptionSource.STRIPE },
          });
        }

        await prisma.business.update({
          where: { id: sub.businessId },
          data: { isActive: true },
        });

        console.log('[webhook] Ödeme başarılı, abonelik aktif + endDate uzatıldı:', sub.businessId);
        break;
      }

      case 'invoice.payment_failed': {
        const invoice = event.data.object as Stripe.Invoice;
        const stripeSubId = typeof invoice.subscription === 'string'
          ? invoice.subscription
          : invoice.subscription?.id;
        if (!stripeSubId) break;

        const sub = await prisma.subscription.findFirst({
          where: { stripeSubscriptionId: stripeSubId },
        });
        if (!sub) break;

        await prisma.payment.create({
          data: {
            subscriptionId: sub.id,
            provider: PaymentProvider.STRIPE,
            stripePaymentId: invoice.payment_intent as string ?? null,
            amount: (invoice.amount_due ?? 0) / 100,
            currency: invoice.currency,
            method: PaymentMethod.CARD,
            status: PaymentStatus.FAILED,
            paidAt: null,
          },
        });

        console.log('[webhook] Ödeme başarısız:', sub.businessId);
        break;
      }

      case 'customer.subscription.deleted': {
        const stripeSub = event.data.object as Stripe.Subscription;
        const sub = await prisma.subscription.findFirst({
          where: { stripeSubscriptionId: stripeSub.id },
        });
        if (!sub) break;

        await prisma.subscription.update({
          where: { id: sub.id },
          data: { status: SubscriptionStatus.CANCELLED },
        });
        await prisma.business.update({
          where: { id: sub.businessId },
          data: { isActive: false },
        });

        console.log('[webhook] Abonelik iptal edildi:', sub.businessId);
        break;
      }
    }
  } catch (err) {
    console.error('[webhook] İşlem hatası:', err);
  }

  res.json({ received: true });
});
