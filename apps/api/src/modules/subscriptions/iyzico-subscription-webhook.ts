import crypto from 'node:crypto';
import { PaymentProvider, PaymentAttemptStatus, Prisma } from '@prisma/client';
import { prisma } from '@appointly/database';
import {
  IyzicoPaymentProvider,
  type IyzicoSubscriptionDetails,
  type IyzicoSubscriptionOrderDetails,
} from '../../lib/payment/iyzico.provider.js';
import { AppError, ErrorCodes } from '../../utils/errors.js';
import { subscriptionsService } from './subscriptions.service.js';

export type IyzicoSubscriptionWebhookPayload = {
  orderReferenceCode: string;
  customerReferenceCode: string;
  subscriptionReferenceCode: string;
  iyziReferenceCode: string;
  iyziEventType: 'subscription.order.success' | 'subscription.order.failure';
  iyziEventTime: number;
};

export function createIyzicoSubscriptionWebhookSignature(input: {
  merchantId: string;
  secretKey: string;
  event: IyzicoSubscriptionWebhookPayload;
}) {
  const message = input.merchantId
    + input.secretKey
    + input.event.iyziEventType
    + input.event.subscriptionReferenceCode
    + input.event.orderReferenceCode
    + input.event.customerReferenceCode;
  return crypto.createHmac('sha256', input.secretKey).update(message).digest('hex');
}

export function verifyIyzicoSubscriptionWebhookSignature(input: {
  merchantId: string;
  secretKey: string;
  event: IyzicoSubscriptionWebhookPayload;
  signature: string | undefined;
}) {
  if (!input.signature) return false;
  const expected = Buffer.from(createIyzicoSubscriptionWebhookSignature(input), 'utf8');
  const received = Buffer.from(input.signature.trim().toLowerCase(), 'utf8');
  return expected.length === received.length && crypto.timingSafeEqual(expected, received);
}

function findOrder(detail: IyzicoSubscriptionDetails, orderReferenceCode: string) {
  return detail.orders.find((order) => order.referenceCode === orderReferenceCode) ?? null;
}

function latestAttemptForOrder(order: IyzicoSubscriptionOrderDetails) {
  return [...order.paymentAttempts].sort((a, b) => Number(b.createdDate ?? 0) - Number(a.createdDate ?? 0))[0];
}

async function findPaymentAttempt(order: IyzicoSubscriptionOrderDetails) {
  const ids = order.paymentAttempts
    .map((attempt) => attempt.conversationId)
    .filter((value): value is string => Boolean(value));
  if (ids.length === 0) return null;
  return prisma.paymentAttempt.findFirst({
    where: { id: { in: ids }, provider: PaymentProvider.IYZICO },
    orderBy: { createdAt: 'desc' },
  });
}

async function claimWebhookEvent(event: IyzicoSubscriptionWebhookPayload) {
  const existing = await prisma.iyzicoWebhookEvent.findUnique({
    where: { iyziReferenceCode: event.iyziReferenceCode },
  });
  if (existing?.processedAt) return { duplicate: true as const, record: existing };

  let record = existing;
  if (!record) {
    try {
      record = await prisma.iyzicoWebhookEvent.create({
        data: {
          iyziReferenceCode: event.iyziReferenceCode,
          eventType: event.iyziEventType,
          subscriptionReferenceCode: event.subscriptionReferenceCode,
          orderReferenceCode: event.orderReferenceCode,
          customerReferenceCode: event.customerReferenceCode,
          eventTime: new Date(event.iyziEventTime),
          payload: event,
        },
      });
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') throw error;
      record = await prisma.iyzicoWebhookEvent.findUniqueOrThrow({
        where: { iyziReferenceCode: event.iyziReferenceCode },
      });
      if (record.processedAt) return { duplicate: true as const, record };
    }
  }

  const claimed = await prisma.iyzicoWebhookEvent.update({
    where: { id: record.id },
    data: { processingAttempts: { increment: 1 }, processingError: null },
  });
  return { duplicate: false as const, record: claimed };
}

export async function processIyzicoSubscriptionWebhook(
  event: IyzicoSubscriptionWebhookPayload,
  provider = new IyzicoPaymentProvider(),
) {
  const claimed = await claimWebhookEvent(event);
  if (claimed.duplicate) return { duplicate: true };

  try {
    const detail = await provider.getSubscriptionDetails(event.subscriptionReferenceCode);
    if (detail.customerReferenceCode !== event.customerReferenceCode) {
      throw new AppError('iyzico webhook musteri referansi uyusmuyor', 409, ErrorCodes.CONFLICT);
    }
    const order = findOrder(detail, event.orderReferenceCode);
    if (!order) {
      throw new AppError('iyzico webhook siparisi henuz sorgulanamiyor', 503, ErrorCodes.SERVICE_UNAVAILABLE);
    }

    const [subscription, attempt] = await Promise.all([
      prisma.subscription.findUnique({
        where: { iyzicoSubscriptionReferenceCode: event.subscriptionReferenceCode },
      }),
      findPaymentAttempt(order),
    ]);
    if (!subscription && !attempt) {
      throw new AppError('iyzico webhook isletme eslesmesi bulunamadi', 503, ErrorCodes.SERVICE_UNAVAILABLE);
    }

    if (event.iyziEventType === 'subscription.order.success') {
      if (order.orderStatus !== 'SUCCESS') {
        throw new AppError('iyzico siparis durumu henuz basarili degil', 503, ErrorCodes.SERVICE_UNAVAILABLE);
      }
      const businessId = subscription?.businessId ?? attempt!.businessId;
      const plan = subscription?.plan ?? attempt!.plan;
      const amountKurus = Math.round(order.price * 100);
      if (attempt && (attempt.amountKurus !== amountKurus || attempt.currency.toUpperCase() !== order.currencyCode)) {
        throw new AppError('iyzico webhook tutari odeme denemesiyle uyusmuyor', 409, ErrorCodes.CONFLICT);
      }

      await subscriptionsService.activateIyzico({
        businessId,
        plan,
        price: order.price,
        subscriptionReferenceCode: detail.referenceCode,
        customerReferenceCode: detail.customerReferenceCode,
        pricingPlanReferenceCode: detail.pricingPlanReferenceCode,
        providerStatus: detail.subscriptionStatus,
        startDate: detail.startDate,
        currentPeriodStart: order.startPeriod,
        currentPeriodEnd: order.endPeriod,
        orderReferenceCode: order.referenceCode,
      });
      if (attempt) {
        await prisma.paymentAttempt.update({
          where: { id: attempt.id },
          data: {
            status: PaymentAttemptStatus.SUCCEEDED,
            verifiedAt: new Date(),
            processedAt: attempt.processedAt ?? new Date(),
            providerPayload: {
              source: 'iyzico_subscription_webhook',
              subscriptionReferenceCode: detail.referenceCode,
              orderReferenceCode: order.referenceCode,
            },
          },
        });
      }
      await prisma.subscription.update({
        where: { businessId },
        data: { renewalLockedUntil: null },
      });
    } else {
      const paymentAttempt = latestAttemptForOrder(order);
      const reason = paymentAttempt?.errorMessage
        ?? paymentAttempt?.errorCode
        ?? 'iyzico yinelenen odemeyi alamadi';
      if (subscription) {
        await subscriptionsService.recordIyzicoPaymentFailure({
          businessId: subscription.businessId,
          orderReferenceCode: order.referenceCode,
          reason,
          amount: order.price,
          currency: order.currencyCode,
          eventReferenceCode: event.iyziReferenceCode,
        });
      }
      if (attempt) {
        await prisma.paymentAttempt.update({
          where: { id: attempt.id },
          data: {
            status: PaymentAttemptStatus.FAILED,
            verifiedAt: new Date(),
            providerPayload: {
              source: 'iyzico_subscription_webhook',
              subscriptionReferenceCode: detail.referenceCode,
              orderReferenceCode: order.referenceCode,
              failureReason: reason,
            },
          },
        });
      }
    }

    await prisma.iyzicoWebhookEvent.update({
      where: { id: claimed.record.id },
      data: { processedAt: new Date(), processingError: null },
    });
    return { duplicate: false };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Bilinmeyen webhook hatasi';
    await prisma.iyzicoWebhookEvent.update({
      where: { id: claimed.record.id },
      data: { processingError: message.slice(0, 1000) },
    }).catch(() => undefined);
    throw error;
  }
}
