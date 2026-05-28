import { Router } from 'express';
import Stripe from 'stripe';
import { prisma } from '@appointly/database';
import { SubscriptionStatus, PaymentMethod, PaymentStatus } from '@prisma/client';

export const webhookRouter = Router();

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY ?? '');

webhookRouter.post('/', async (req, res) => {
  const sig = req.headers['stripe-signature'];
  const secret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!secret || !sig) {
    res.status(400).json({ error: 'Webhook secret eksik' });
    return;
  }

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(req.body as Buffer, sig, secret);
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

        await prisma.payment.create({
          data: {
            subscriptionId: sub.id,
            stripePaymentId: invoice.payment_intent as string ?? null,
            amount: (invoice.amount_paid ?? 0) / 100,
            currency: invoice.currency,
            method: PaymentMethod.CARD,
            status: PaymentStatus.SUCCESS,
            paidAt: new Date(),
          },
        });

        await prisma.subscription.update({
          where: { id: sub.id },
          data: { status: SubscriptionStatus.ACTIVE },
        });

        await prisma.business.update({
          where: { id: sub.businessId },
          data: { isActive: true },
        });

        console.log('[webhook] Ödeme başarılı, abonelik aktif:', sub.businessId);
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
