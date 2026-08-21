import crypto from 'node:crypto';
import { Router } from 'express';
import { body } from 'express-validator';
import { Prisma, PaymentProvider as PrismaPaymentProvider } from '@prisma/client';
import type { PaymentAttemptStatus, SubscriptionPlan } from '@prisma/client';
import { prisma } from '@appointly/database';
import { getPaymentProvider, getSelectedPaymentCapabilities, getSelectedPaymentProviderName } from '../../lib/payment/index.js';
import { assertBusinessOwnerOrAdmin } from '../../lib/business-access.js';
import { AppError, asyncHandler, ErrorCodes, sendSuccess } from '../../utils/errors.js';
import { authenticate, requireRole, validateRequest } from '../auth/auth.middleware.js';
import { requireCurrentLegalAcceptance } from '../legal/legal-policy.js';
import { SubscriptionPurchaseService } from './subscription-purchase.service.js';
import { subscriptionsService } from './subscriptions.service.js';
import { createSubscriptionReturnState } from './subscription-return-state.js';
import type { PaymentAttemptRecord } from './subscription-purchase.service.js';
import { verifyAppleSubscriptionTransaction } from '../../lib/payment/apple-app-store.js';
import { getTrustedApiBaseUrl } from '../../utils/public-url.js';

function toAttemptRecord(record: {
  id: string;
  businessId: string;
  userId: string;
  provider: PrismaPaymentProvider;
  externalOrderId: string;
  plan: SubscriptionPlan;
  amountKurus: number;
  currency: string;
  status: PaymentAttemptStatus;
  returnTarget: string;
  providerPayload: Prisma.JsonValue | null;
  expiresAt: Date;
  verifiedAt: Date | null;
  processedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}): PaymentAttemptRecord {
  if (
    record.provider === PrismaPaymentProvider.APPLE
    || record.provider === PrismaPaymentProvider.GOOGLE_PLAY
  ) {
    throw new AppError('Mağaza ödemeleri payment attempt akışını kullanmaz', 500, ErrorCodes.INTERNAL_ERROR);
  }
  return {
    ...record,
    provider: record.provider,
    plan: record.plan,
    status: record.status,
    providerPayload: (record.providerPayload as Record<string, unknown> | null) ?? null,
  };
}

function toAttemptCreateInput(input: PaymentAttemptRecord): Prisma.PaymentAttemptUncheckedCreateInput {
  return {
    id: input.id,
    businessId: input.businessId,
    userId: input.userId,
    provider: input.provider,
    externalOrderId: input.externalOrderId,
    plan: input.plan,
    amountKurus: input.amountKurus,
    currency: input.currency,
    status: input.status,
    returnTarget: input.returnTarget,
    providerPayload: input.providerPayload
      ? (input.providerPayload as Prisma.InputJsonValue)
      : Prisma.JsonNull,
    expiresAt: input.expiresAt,
    verifiedAt: input.verifiedAt,
    processedAt: input.processedAt,
    createdAt: input.createdAt,
    updatedAt: input.updatedAt,
  };
}

function toAttemptUpdateInput(data: Partial<PaymentAttemptRecord>): Prisma.PaymentAttemptUncheckedUpdateInput {
  const update: Prisma.PaymentAttemptUncheckedUpdateInput = {};

  if (data.provider) update.provider = data.provider;
  if (data.externalOrderId) update.externalOrderId = data.externalOrderId;
  if (data.plan) update.plan = data.plan;
  if (typeof data.amountKurus === 'number') update.amountKurus = data.amountKurus;
  if (data.currency) update.currency = data.currency;
  if (data.status) update.status = data.status;
  if (data.returnTarget) update.returnTarget = data.returnTarget;
  if ('providerPayload' in data) {
    update.providerPayload = data.providerPayload
      ? (data.providerPayload as Prisma.InputJsonValue)
      : Prisma.JsonNull;
  }
  if ('expiresAt' in data) update.expiresAt = data.expiresAt ?? undefined;
  if ('verifiedAt' in data) update.verifiedAt = data.verifiedAt ?? null;
  if ('processedAt' in data) update.processedAt = data.processedAt ?? null;

  return update;
}

export function buildSubscriptionPurchaseService() {
  return new SubscriptionPurchaseService({
    providerName: getSelectedPaymentProviderName(),
    provider: getPaymentProvider(),
    attempts: {
      async create(input) {
        return toAttemptRecord(await prisma.paymentAttempt.create({ data: toAttemptCreateInput(input) }));
      },
      async findById(id) {
        const record = await prisma.paymentAttempt.findUnique({ where: { id } });
        return record ? toAttemptRecord(record) : null;
      },
      async update(id, data) {
        return toAttemptRecord(await prisma.paymentAttempt.update({ where: { id }, data: toAttemptUpdateInput(data) }));
      },
      async markSucceededIfUnprocessed(id, data) {
        const result = await prisma.paymentAttempt.updateMany({
          // iyzico sonucu sonradan basarili olarak kesinlesebilir veya daha once
          // eksik conversationId nedeniyle yanlislikla FAILED yazilmis olabilir.
          where: { id, processedAt: null, status: { in: ['PENDING', 'FAILED'] } },
          data: {
            ...toAttemptUpdateInput(data),
            status: 'SUCCEEDED',
          },
        });
        return result.count > 0;
      },
      async expireStaleForBusiness(businessId, now) {
        await prisma.paymentAttempt.updateMany({
          where: {
            businessId,
            provider: PrismaPaymentProvider.IYZICO,
            status: 'PENDING',
            expiresAt: { lte: now },
          },
          data: { status: 'EXPIRED' },
        });
      },
      async findPendingForBusiness(businessId) {
        const record = await prisma.paymentAttempt.findFirst({
          where: {
            businessId,
            provider: PrismaPaymentProvider.IYZICO,
            status: 'PENDING',
          },
          orderBy: { createdAt: 'desc' },
        });
        return record ? toAttemptRecord(record) : null;
      },
    },
    plans: {
      async getPlanConfig(plan) {
        return subscriptionsService.getPlanConfig(plan);
      },
    },
    businesses: {
      async getById(businessId) {
        const business = await prisma.business.findUnique({
          where: { id: businessId },
          include: {
            owner: { select: { email: true, firstName: true, lastName: true } },
            address: { select: { street: true, city: true, country: true, postalCode: true } },
            subscription: { select: { status: true, endDate: true, source: true, isRecurring: true } },
          },
        });
        if (!business) return null;
        return {
          id: business.id,
          phone: business.phone,
          ownerEmail: business.owner?.email ?? null,
          ownerFirstName: business.owner.firstName,
          ownerLastName: business.owner.lastName,
          address: business.address,
          subscription: business.subscription,
        };
      },
    },
    subscriptions: {
      async create(input) {
        if (input.provider === 'IYZICO' && input.subscriptionData) {
          return subscriptionsService.activateIyzico({
            businessId: input.businessId,
            plan: input.plan,
            price: input.price,
            ...input.subscriptionData,
          });
        }
        return subscriptionsService.create({
          businessId: input.businessId,
          plan: input.plan,
          price: input.price,
          method: input.method,
          provider: input.provider === 'IYZICO'
            ? PrismaPaymentProvider.IYZICO
            : input.provider === 'TAMI'
              ? PrismaPaymentProvider.TAMI
              : PrismaPaymentProvider.STRIPE,
          providerPaymentId: input.providerPaymentId,
        });
      },
      async getByBusiness(businessId) {
        return subscriptionsService.getByBusiness(businessId);
      },
    },
    clock: () => new Date(),
    idFactory: () => crypto.randomUUID(),
  });
}

/**
 * Abonelik sozlesmesi kabulunu dogrular; uyusmazlikta plain Error yerine 422
 * AppError firlatir (aksi halde genel handler 500 donuyor ve istemci mesaji
 * "sunucu hatasi" gibi gosteriyordu).
 */
function requireLegalAcceptanceOr422(body: { agreementAccepted?: unknown; agreementVersion?: unknown }) {
  try {
    return requireCurrentLegalAcceptance({
      documentKey: 'BUSINESS_SUBSCRIPTION',
      accepted: body.agreementAccepted === true,
      version: body.agreementVersion as string,
    });
  } catch (error) {
    throw new AppError(
      error instanceof Error ? error.message : 'Güncel sözleşmenin kabul edilmesi zorunludur',
      422,
      ErrorCodes.VALIDATION_ERROR,
    );
  }
}

export const subscriptionPurchaseRouter: Router = Router({ mergeParams: true });

subscriptionPurchaseRouter.get(
  '/plans',
  authenticate,
  requireRole('BUSINESS_OWNER', 'ADMIN'),
  asyncHandler(async (req, res) => {
    const businessId = req.params.id as string;
    await assertBusinessOwnerOrAdmin(businessId, req.user!.userId, req.user!.role);
    const provider = getSelectedPaymentProviderName();
    const availablePlans = await subscriptionsService.getPlanConfigs();
    const plans = provider === 'iyzico'
      ? availablePlans
      : availablePlans.filter((plan) => plan.key !== 'TEST_DAILY');
    sendSuccess(res, {
      plans,
      provider,
      capabilities: getSelectedPaymentCapabilities(),
    });
  }),
);

subscriptionPurchaseRouter.post(
  '/checkout',
  authenticate,
  requireRole('BUSINESS_OWNER', 'ADMIN'),
  [
    body('plan').isIn(['TEST_DAILY', 'MONTHLY', 'QUARTERLY', 'BIANNUAL', 'ANNUAL']),
    body('billingType').optional().equals('recurring'),
    body('agreementAccepted').custom((value) => value === true),
    body('agreementVersion').isString().trim().notEmpty(),
    body('returnTarget').isString().trim().notEmpty(),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const businessId = req.params.id as string;
    await assertBusinessOwnerOrAdmin(businessId, req.user!.userId, req.user!.role);

    if (req.body.plan === 'TEST_DAILY' && getSelectedPaymentProviderName() !== 'iyzico') {
      throw new AppError('Gunluk test plani yalnizca iyzico ile kullanilabilir', 422, ErrorCodes.VALIDATION_ERROR);
    }

    const capabilities = getSelectedPaymentCapabilities();
    if (!capabilities.recurring) {
      throw new AppError('Bu odeme saglayicisinda otomatik yenileme desteklenmiyor', 422, ErrorCodes.VALIDATION_ERROR);
    }

    // Surum uyusmazligi sunucu hatasi degil; 500 yerine 422 + mesaj donsun ki
    // web/mobil kullaniciya ne yapacagini soyleyebilsin.
    const legalAcceptance = requireLegalAcceptanceOr422(req.body);

    const purchaseService = buildSubscriptionPurchaseService();
    const result = await purchaseService.startCheckout({
      businessId,
      userId: req.user!.userId,
      plan: req.body.plan,
      returnTarget: req.body.returnTarget,
      customerIp: req.ip ?? req.socket.remoteAddress ?? '127.0.0.1',
      successCallbackUrl: (attemptId) => {
        const state = createSubscriptionReturnState({
          attemptId,
          returnTarget: req.body.returnTarget,
        });
        return `${getTrustedApiBaseUrl()}/api/subscription-return/${getSelectedPaymentProviderName()}?state=${encodeURIComponent(state)}`;
      },
      checkoutPageUrl: (attemptId) => {
        const state = createSubscriptionReturnState({
          attemptId,
          returnTarget: req.body.returnTarget,
        });
        return `${getTrustedApiBaseUrl()}/api/subscription-checkout/iyzico?state=${encodeURIComponent(state)}`;
      },
    });

    const planDef = await subscriptionsService.getPlanConfig(req.body.plan);
    await prisma.legalAcceptance.create({
      data: {
        userId: req.user!.userId,
        businessId,
        documentKey: legalAcceptance.documentKey,
        documentVersion: legalAcceptance.documentVersion,
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
        planKey: req.body.plan,
        amountKurus: planDef?.amountKurus ?? null,
        currency: 'TRY',
        billingType: 'recurring',
        paymentReference: result.attemptId,
        context: { provider: result.provider, kdvIncluded: true },
      },
    });

    sendSuccess(res, {
      ...result,
      sessionId: result.attemptId,
      capabilities,
    });
  }),
);

subscriptionPurchaseRouter.post(
  '/verify',
  authenticate,
  requireRole('BUSINESS_OWNER', 'ADMIN'),
  [body('attemptId').optional().isString().notEmpty(), body('sessionId').optional().isString().notEmpty()],
  validateRequest,
  asyncHandler(async (req, res) => {
    const businessId = req.params.id as string;
    await assertBusinessOwnerOrAdmin(businessId, req.user!.userId, req.user!.role);

    const attemptId = (req.body.attemptId ?? req.body.sessionId) as string | undefined;
    if (!attemptId) {
      throw new AppError('attemptId gerekli', 400, ErrorCodes.BAD_REQUEST);
    }

    const purchaseService = buildSubscriptionPurchaseService();
    const result = await purchaseService.verifyAttempt({
      attemptId,
      businessId,
      userId: req.user!.userId,
    });

    sendSuccess(res, result, 200, result.status === 'paid' ? 'Abonelik aktiflesti' : null);
  }),
);

subscriptionPurchaseRouter.post(
  '/retry-payment',
  authenticate,
  requireRole('BUSINESS_OWNER', 'ADMIN'),
  asyncHandler(async (req, res) => {
    const businessId = req.params.id as string;
    await assertBusinessOwnerOrAdmin(businessId, req.user!.userId, req.user!.role);
    const result = await subscriptionsService.retryIyzicoPayment(businessId);
    sendSuccess(res, result, 202, 'Odeme tekrar denemeye alindi');
  }),
);

subscriptionPurchaseRouter.post(
  '/apple/verify',
  authenticate,
  requireRole('BUSINESS_OWNER', 'ADMIN'),
  [
    body('transactionId').isString().trim().notEmpty(),
    body('agreementAccepted').custom((value) => value === true),
    body('agreementVersion').isString().trim().notEmpty(),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const businessId = req.params.id as string;
    await assertBusinessOwnerOrAdmin(businessId, req.user!.userId, req.user!.role);

    // Surum uyusmazligi sunucu hatasi degil; 500 yerine 422 + mesaj donsun ki
    // web/mobil kullaniciya ne yapacagini soyleyebilsin.
    const legalAcceptance = requireLegalAcceptanceOr422(req.body);

    const verification = await verifyAppleSubscriptionTransaction(req.body.transactionId as string);
    const planDef = await subscriptionsService.getPlanConfig(verification.plan);
    if (!planDef) {
      throw new AppError('Apple plan tanimi bulunamadi', 400, ErrorCodes.BAD_REQUEST);
    }

    const sub = await subscriptionsService.activateApple({
      businessId,
      plan: verification.plan as SubscriptionPlan,
      price: planDef.amountKurus / 100,
      transactionId: verification.transaction.transactionId,
      originalTransactionId: verification.transaction.originalTransactionId ?? null,
      productId: verification.transaction.productId,
      purchaseDate: verification.purchaseDate,
      expiresDate: verification.expiresDate,
      environment: verification.transaction.environment ?? null,
      signedTransactionInfo: verification.signedTransactionInfo,
    });

    await prisma.legalAcceptance.create({
      data: {
        userId: req.user!.userId,
        businessId,
        documentKey: legalAcceptance.documentKey,
        documentVersion: legalAcceptance.documentVersion,
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
        planKey: verification.plan,
        amountKurus: planDef.amountKurus,
        currency: 'TRY',
        billingType: 'apple_auto_renewable',
        paymentReference: verification.transaction.transactionId,
        context: {
          provider: 'APPLE',
          productId: verification.transaction.productId,
          originalTransactionId: verification.transaction.originalTransactionId ?? null,
          environment: verification.transaction.environment ?? null,
          introductoryOffer: verification.transaction.offerType ?? null,
        },
      },
    });

    sendSuccess(res, sub, 200, 'Apple aboneligi aktifleştirildi');
  }),
);
