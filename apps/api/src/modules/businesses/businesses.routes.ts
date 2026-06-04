import { Router } from 'express';
import { param } from 'express-validator';
import { authenticate, requireRole, validateRequest } from '../auth/auth.middleware.js';
import {
  businessCalendarValidator,
  createManualAppointmentValidator,
} from '../appointments/appointments.validators.js';
import { appointmentsController } from '../appointments/appointments.controller.js';
import { listBusinessReviewsValidator } from '../reviews/reviews.validators.js';
import { reviewsController } from '../reviews/reviews.controller.js';
import { servicesRouter } from '../services/services.routes.js';
import { staffRouter } from '../staff/staff.routes.js';
import { serviceCategoriesRouter } from '../service-categories/service-categories.routes.js';
import { businessImagesRouter } from '../business-images/business-images.routes.js';
import { socialLinksRouter } from './social-links.routes.js';
import { checkoutRouter } from './checkout.routes.js';
import { customersRouter } from './customers.routes.js';
import { timeOffRouter } from '../time-off/time-off.routes.js';
import { businessesController } from './businesses.controller.js';
import {
  availabilityValidator,
  createBusinessValidator,
  listBusinessesValidator,
  slugParamValidator,
  updateBusinessValidator,
  updateHoursValidator,
} from './businesses.validators.js';
import { subscriptionsService } from '../subscriptions/subscriptions.service.js';
import { StripePaymentProvider } from '../../lib/payment/stripe.provider.js';
import { prisma } from '@appointly/database';
import { body } from 'express-validator';
import { asyncHandler, sendSuccess, AppError, ErrorCodes } from '../../utils/errors.js';

export const businessesRouter = Router();

// ─── Plan tanımları (for-business sayfasıyla tutarlı) ─────────────────────────
const SUBSCRIPTION_PLANS = [
  { key: 'MONTHLY',   label: 'Aylık',    months: 1,  amountKurus: 49900  },
  { key: 'QUARTERLY', label: '3 Aylık',  months: 3,  amountKurus: 129900 },
  { key: 'BIANNUAL',  label: '6 Aylık',  months: 6,  amountKurus: 239900 },
  { key: 'ANNUAL',    label: 'Yıllık',   months: 12, amountKurus: 399900 },
];

businessesRouter.get(
  '/',
  listBusinessesValidator,
  validateRequest,
  businessesController.list,
);

businessesRouter.post(
  '/',
  authenticate,
  requireRole('BUSINESS_OWNER'),
  createBusinessValidator,
  validateRequest,
  businessesController.create,
);

businessesRouter.get(
  '/:id/availability',
  availabilityValidator,
  validateRequest,
  businessesController.getAvailability,
);

businessesRouter.get(
  '/:id/stats',
  authenticate,
  businessesController.getStats,
);

businessesRouter.get(
  '/:id/reports',
  authenticate,
  businessesController.getReports,
);

businessesRouter.put(
  '/:id/hours',
  authenticate,
  updateHoursValidator,
  validateRequest,
  businessesController.updateHours,
);

businessesRouter.get(
  '/:id/hours',
  authenticate,
  businessesController.getHours,
);

businessesRouter.put(
  '/:id',
  authenticate,
  updateBusinessValidator,
  validateRequest,
  businessesController.update,
);

businessesRouter.get(
  '/:businessId/appointments',
  authenticate,
  businessCalendarValidator,
  validateRequest,
  appointmentsController.listBusinessCalendar,
);

businessesRouter.post(
  '/:businessId/appointments/manual',
  authenticate,
  requireRole('BUSINESS_OWNER', 'STAFF'),
  createManualAppointmentValidator,
  validateRequest,
  appointmentsController.createManual,
);

businessesRouter.get(
  '/:businessId/reviews',
  listBusinessReviewsValidator,
  validateRequest,
  reviewsController.listByBusiness,
);

// ─── Subscription (business-owner erişimi) ────────────────────────────────────
businessesRouter.get(
  '/:id/subscription',
  authenticate,
  requireRole('BUSINESS_OWNER', 'STAFF', 'ADMIN'),
  [param('id').isUUID()],
  validateRequest,
  asyncHandler(async (req, res) => {
    const sub = await subscriptionsService.getByBusiness(req.params.id as string);
    sendSuccess(res, sub ?? null);
  }),
);

businessesRouter.get(
  '/:id/subscription/plans',
  authenticate,
  [param('id').isUUID()],
  validateRequest,
  asyncHandler(async (_req, res) => {
    sendSuccess(res, { plans: SUBSCRIPTION_PLANS, provider: 'stripe' });
  }),
);

businessesRouter.post(
  '/:id/subscription/cancel',
  authenticate,
  requireRole('BUSINESS_OWNER', 'ADMIN'),
  [param('id').isUUID()],
  validateRequest,
  asyncHandler(async (req, res) => {
    const sub = await subscriptionsService.cancel(req.params.id as string);
    sendSuccess(res, sub, 200, 'Abonelik iptal edildi');
  }),
);

businessesRouter.post(
  '/:id/subscription/renew',
  authenticate,
  requireRole('BUSINESS_OWNER', 'ADMIN'),
  [param('id').isUUID()],
  validateRequest,
  asyncHandler(async (req, res) => {
    const sub = await subscriptionsService.reactivate(req.params.id as string);
    sendSuccess(res, sub, 200, 'Abonelik yeniden aktifleştirildi');
  }),
);

// Stripe Checkout Session (tek seferlik ödeme — plan satın al)
//
// successUrl/cancelUrl mobil'den gelebileceği için (exp://, appointly://)
// Stripe HTTPS bekler diye backend kendi HTTPS proxy endpoint'ini kullanır:
//   API_URL/api/subscription-return/success?app_url=<mobile-deep-link>&session_id={CHECKOUT_SESSION_ID}
// Bu endpoint HTML döndürür, JS ile mobile deep link'e atlatır.
businessesRouter.post(
  '/:id/subscription/checkout',
  authenticate,
  requireRole('BUSINESS_OWNER', 'ADMIN'),
  [
    param('id').isUUID(),
    body('plan').isIn(['MONTHLY', 'QUARTERLY', 'BIANNUAL', 'ANNUAL']),
    body('successUrl').isString().notEmpty(),
    body('cancelUrl').isString().notEmpty(),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const businessId = req.params.id as string;
    const { plan, successUrl, cancelUrl } = req.body as { plan: string; successUrl: string; cancelUrl: string };

    const planDef = SUBSCRIPTION_PLANS.find((p) => p.key === plan);
    if (!planDef) throw new AppError('Geçersiz plan', 400, ErrorCodes.BAD_REQUEST);

    const business = await prisma.business.findUnique({
      where: { id: businessId },
      include: { owner: { select: { email: true } } },
    });
    if (!business) throw new AppError('İşletme bulunamadı', 404, ErrorCodes.NOT_FOUND);

    // Eğer mobile özel scheme (exp/appointly) ise — backend proxy kullan
    const apiBase = process.env.API_URL || `http://${req.get('host')}`;
    const wrapMobileUrl = (rawUrl: string, kind: 'success' | 'cancel') => {
      if (/^https?:\/\//i.test(rawUrl)) return rawUrl; // Web zaten HTTPS
      // Stripe {CHECKOUT_SESSION_ID} placeholder'ı korumalı — kullanıcı kaldırırsa biz ekleyelim
      const appUrl = encodeURIComponent(rawUrl);
      // Stripe placeholder'ları URL encode etmeden bırak: {CHECKOUT_SESSION_ID}
      const sessionPart = kind === 'success' ? '&session_id={CHECKOUT_SESSION_ID}' : '';
      return `${apiBase}/api/subscription-return/${kind}?app_url=${appUrl}${sessionPart}`;
    };

    const provider = new StripePaymentProvider();
    const result = await provider.createCheckout({
      businessId,
      plan,
      amountKurus: planDef.amountKurus,
      currency: 'try',
      successUrl: wrapMobileUrl(successUrl, 'success'),
      cancelUrl:  wrapMobileUrl(cancelUrl,  'cancel'),
      customerEmail: business.owner?.email,
    });

    sendSuccess(res, result);
  }),
);

businessesRouter.post(
  '/:id/subscription/verify',
  authenticate,
  requireRole('BUSINESS_OWNER', 'ADMIN'),
  [
    param('id').isUUID(),
    body('sessionId').isString().notEmpty(),
    body('plan').isIn(['MONTHLY', 'QUARTERLY', 'BIANNUAL', 'ANNUAL']),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const businessId = req.params.id as string;
    const { sessionId, plan } = req.body as { sessionId: string; plan: string };

    // BILLING GÜVENCESİ — Idempotency:
    // Aynı Stripe sessionId daha önce işlendiyse, mevcut subscription'ı dön.
    // Bu, kullanıcı:
    //  - WebBrowser'i kapatıp tekrar açtığında
    //  - Network glitch'te request'i tekrar gönderdiğinde
    //  - "Verify failed" görüp tekrar denediğinde
    // çift abonelik/çift ödeme yaşamayı önler.
    const existingPayment = await prisma.payment.findFirst({
      where: { stripePaymentId: sessionId },
      include: {
        subscription: {
          include: { payments: { orderBy: { createdAt: 'desc' } } },
        },
      },
    });
    if (existingPayment?.subscription) {
      sendSuccess(res, existingPayment.subscription, 200, 'Bu ödeme zaten işlendi');
      return;
    }

    const provider = new StripePaymentProvider();
    const result = await provider.verifyCheckout(sessionId);

    if (result.status !== 'paid') {
      throw new AppError('Ödeme tamamlanmadı', 400, ErrorCodes.BAD_REQUEST);
    }

    const planDef = SUBSCRIPTION_PLANS.find((p) => p.key === plan);
    if (!planDef) throw new AppError('Geçersiz plan', 400, ErrorCodes.BAD_REQUEST);

    // Çapraz doğrulama: Stripe'tan dönen tutar bizim plan tutarımızla eşleşmeli
    // (kullanıcı body'de plan='ANNUAL' yazıp ucuz session ile bypass edemesin)
    const stripeAmountKurus = Math.round((result.amountPaid ?? 0) * 100);
    if (stripeAmountKurus !== planDef.amountKurus) {
      throw new AppError(
        `Ödenen tutar (${stripeAmountKurus / 100}₺) plan tutarıyla uyuşmuyor (${planDef.amountKurus / 100}₺)`,
        400,
        ErrorCodes.BAD_REQUEST,
      );
    }

    // Stripe metadata businessId ile request businessId aynı mı? (session başka işletmeye ait olmasın)
    const metaBusinessId = result.metadata?.businessId;
    if (metaBusinessId && metaBusinessId !== businessId) {
      throw new AppError(
        'Bu ödeme başka bir işletmeye ait',
        403,
        ErrorCodes.FORBIDDEN,
      );
    }

    const sub = await subscriptionsService.create({
      businessId,
      plan: plan as any,
      price: planDef.amountKurus / 100,
      method: 'CARD' as any,
      stripeSessionId: sessionId, // payment kaydı bu ID ile → idempotency anahtarı
    });

    sendSuccess(res, sub, 200, 'Abonelik aktifleştirildi');
  }),
);

// ─── Sub-routers ──────────────────────────────────────────────────────────────
businessesRouter.use('/:businessId/services', servicesRouter);
businessesRouter.use('/:businessId/staff', staffRouter);
businessesRouter.use('/:businessId/service-categories', serviceCategoriesRouter);
businessesRouter.use('/:businessId/images', businessImagesRouter);
businessesRouter.use('/:businessId/social-links', socialLinksRouter);
businessesRouter.use('/:businessId/checkouts', checkoutRouter);
businessesRouter.use('/:businessId/customers', customersRouter);
businessesRouter.use('/:businessId/time-off', timeOffRouter);

// ─── Sadakat Puanı ───────────────────────────────────────────────────────────
import { loyaltyService } from './loyalty.service.js';

// Ayarları oku
businessesRouter.get(
  '/:businessId/loyalty/settings',
  authenticate,
  asyncHandler(async (req, res) => {
    const result = await loyaltyService.getSettings(
      req.params.businessId as string,
      req.user!.userId,
      req.user!.role,
    );
    sendSuccess(res, result);
  }),
);

// Ayarları güncelle (sadece owner)
businessesRouter.patch(
  '/:businessId/loyalty/settings',
  authenticate,
  requireRole('BUSINESS_OWNER', 'ADMIN'),
  body('enabled').optional().isBoolean(),
  body('earnRate').optional().isInt({ min: 0, max: 100 }),
  validateRequest,
  asyncHandler(async (req, res) => {
    const result = await loyaltyService.updateSettings(
      req.params.businessId as string,
      req.user!.userId,
      req.user!.role,
      { enabled: req.body.enabled, earnRate: req.body.earnRate },
    );
    sendSuccess(res, result, 200, 'Ayarlar güncellendi');
  }),
);

// Bir müşterinin puanını oku (?customerId= veya ?manualCustomerId=)
businessesRouter.get(
  '/:businessId/loyalty/customer',
  authenticate,
  asyncHandler(async (req, res) => {
    const customerId = req.query.customerId as string | undefined;
    const manualCustomerId = req.query.manualCustomerId as string | undefined;
    const result = await loyaltyService.getCustomerLoyalty(
      req.params.businessId,
      { userId: customerId, manualCustomerId },
      req.user!.userId,
      req.user!.role,
    );
    sendSuccess(res, result);
  }),
);

// Manuel puan ekle/düş (owner)
businessesRouter.post(
  '/:businessId/loyalty/adjust',
  authenticate,
  requireRole('BUSINESS_OWNER', 'ADMIN'),
  body('points').isInt(),
  body('customerId').optional().isUUID(),
  body('manualCustomerId').optional().isUUID(),
  body('note').optional().isString(),
  validateRequest,
  asyncHandler(async (req, res) => {
    const result = await loyaltyService.manualAdjust(
      req.params.businessId as string,
      req.user!.userId,
      req.user!.role,
      {
        customerId: req.body.customerId,
        manualCustomerId: req.body.manualCustomerId,
        points: req.body.points,
        note: req.body.note,
      },
    );
    sendSuccess(res, result, 200, 'Puan güncellendi');
  }),
);

// ─── Slug route EN SONA — diğer /:param route'larını gölgelemesin ─────────────
businessesRouter.get(
  '/:slug',
  slugParamValidator,
  validateRequest,
  businessesController.getBySlug,
);
