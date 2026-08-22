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
import { sectionsRouter } from '../sections/sections.routes.js';
import { resourcesRouter } from '../resources/resources.routes.js';
import { waitlistRouter } from '../waitlist/waitlist.routes.js';
import { productsRouter } from '../products/products.routes.js';
import { couponsRouter } from '../coupons/coupons.routes.js';
import { commissionsRouter } from '../commissions/commissions.routes.js';
import { businessImagesRouter } from '../business-images/business-images.routes.js';
import { socialLinksRouter } from './social-links.routes.js';
import { checkoutRouter } from './checkout.routes.js';
import { expensesRouter } from './expenses.routes.js';
import { debtsRouter } from './debts.routes.js';
import { cashReportRouter } from './cash-report.routes.js';
import { feedbackRouter } from './feedback.routes.js';
import { customersRouter } from './customers.routes.js';
import { portfolioRouter } from './portfolio.routes.js';
import { campaignsRouter } from '../campaigns/campaigns.routes.js';
import { timeOffRouter } from '../time-off/time-off.routes.js';
import { packagesRouter } from '../packages/packages.routes.js';
import { deletionRequestRouter } from '../deletion-requests/deletion-requests.routes.js';
import { businessesController } from './businesses.controller.js';
import {
  availabilityValidator,
  createBusinessValidator,
  listBusinessesValidator,
  slugParamValidator,
  updateBusinessAddressValidator,
  updateBusinessValidator,
  updateHoursValidator,
} from './businesses.validators.js';
import { subscriptionsService } from '../subscriptions/subscriptions.service.js';
import {
  canPurchaseSubscription,
  resolveCheckoutMetadata,
} from '../subscriptions/subscription-policy.js';
import { subscriptionPurchaseRouter } from '../subscriptions/subscription-purchase.routes.js';
import { StripePaymentProvider } from '../../lib/payment/stripe.provider.js';
import { assertBusinessOwnerOrAdmin, assertBusinessMember } from '../../lib/business-access.js';
import { prisma } from '@appointly/database';
import { body } from 'express-validator';
import { PaymentMethod, type SubscriptionPlan } from '@prisma/client';
import { requireCurrentLegalAcceptance } from '../legal/legal-policy.js';
import { asyncHandler, sendSuccess, AppError, ErrorCodes } from '../../utils/errors.js';
import { getTrustedApiBaseUrl } from '../../utils/public-url.js';
import { isAllowedReturnTarget } from '../subscriptions/subscription-return-state.js';

export const businessesRouter = Router();

async function assertSubscriptionPurchaseAllowed(businessId: string) {
  const subscription = await prisma.subscription.findUnique({ where: { businessId } });
  if (!canPurchaseSubscription(subscription)) {
    throw new AppError(
      'Abonelik yalnızca bitiş tarihine 3 gün veya daha az kaldığında yenilenebilir',
      400,
      ErrorCodes.BAD_REQUEST,
    );
  }
}

businessesRouter.get(
  '/',
  listBusinessesValidator,
  validateRequest,
  businessesController.list,
);

// ─── Konum autocomplete: şehirler ve ilçeler ─────────────────────────────────
// GET /api/businesses/locations — tüm şehir + ilçe kombinasyonları
// GET /api/businesses/locations?city=Istanbul — sadece Istanbul'un ilçeleri
businessesRouter.get(
  '/locations',
  asyncHandler(async (req, res) => {
    const cityFilter = (req.query.city as string | undefined)?.trim();

    // Denemesi veya aboneliği aktif işletmelerden — public veri ile uyumlu
    const addresses = await prisma.businessAddress.findMany({
      where: {
        ...(cityFilter && { city: { contains: cityFilter, mode: 'insensitive' as const } }),
        business: {
          isActive: true,
          isApproved: true,
          subscription: {
            status: { in: ['TRIALING', 'ACTIVE', 'CANCELLED'] },
            endDate: { gt: new Date() },
          },
        },
      },
      select: { city: true, district: true },
    });

    // Türkçe I/İ + büyük-küçük harf farkından doğan çift kayıtları birleştir
    // (örn. "Istanbul" ve "İstanbul" tek şehir olur). Gösterimde Türkçe-doğru
    // varyantı tercih ederiz; ilçeler de aynı şekilde birleşir.
    const fold = (s: string) =>
      s
        .trim()
        .normalize('NFKD')
        .replace(/[̀-ͯ]/g, '') // birleşik aksanları (nokta üstü, sedil...) at
        .replace(/ı/g, 'i')
        .replace(/I/g, 'i')
        .toLowerCase();
    const hasTr = (s: string) => /[çğıöşüİ]/.test(s); // Türkçe karakter (İ dahil)

    type Agg = { display: string; score: number; districts: Map<string, string>; count: number };
    const cityMap = new Map<string, Agg>();

    for (const a of addresses) {
      if (!a.city) continue;
      const key = fold(a.city);
      let agg = cityMap.get(key);
      if (!agg) {
        agg = { display: a.city.trim(), score: -1, districts: new Map(), count: 0 };
        cityMap.set(key, agg);
      }
      agg.count += 1;
      // En doğru gösterim: Türkçe karakterli + baş harfi büyük olanı seç
      const cityT = a.city.trim();
      const score = (hasTr(cityT) ? 2 : 0) + (cityT.charAt(0) === cityT.charAt(0).toLocaleUpperCase('tr-TR') ? 1 : 0);
      if (score > agg.score) { agg.display = cityT; agg.score = score; }
      if (a.district) {
        const dkey = fold(a.district);
        const dT = a.district.trim();
        if (!agg.districts.has(dkey) || hasTr(dT)) agg.districts.set(dkey, dT);
      }
    }

    const locations = Array.from(cityMap.values())
      .map((agg) => ({
        city: agg.display,
        districts: Array.from(agg.districts.values()).sort((a, b) => a.localeCompare(b, 'tr')),
        count: agg.count,
      }))
      .sort((a, b) => b.count - a.count); // popülerden başla

    sendSuccess(res, { locations });
  }),
);

businessesRouter.post(
  '/',
  authenticate,
  // Musteri hesabi da isletme acabilir; rol create icinde yukseltilir.
  requireRole('CUSTOMER', 'BUSINESS_OWNER'),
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

// Menudeki "Isletmeni tamamla" karti — hizmet/personel/saat/fotograf adimlari.
businessesRouter.get(
  '/:id/setup-status',
  authenticate,
  [param('id').isUUID()],
  validateRequest,
  businessesController.getSetupStatus,
);

// '/:id/reports' ile cakismamasi icin ayri, daha uzun yol.
businessesRouter.get(
  '/:id/reports/export',
  authenticate,
  businessesController.exportReports,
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

// Adres ayri uc: PUT /:id isletme bilgisini kismi gunceller, adres ise tam
// kayit olarak degisir (koordinat yoksa sunucu geocode eder). '/:id'den ONCE.
businessesRouter.put(
  '/:id/address',
  authenticate,
  updateBusinessAddressValidator,
  validateRequest,
  businessesController.updateAddress,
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
    await assertBusinessMember(req.params.id as string, req.user!.userId, req.user!.role);
    const sub = await subscriptionsService.getByBusiness(req.params.id as string);
    sendSuccess(res, sub ?? null);
  }),
);
businessesRouter.use('/:id/subscription', subscriptionPurchaseRouter);

businessesRouter.get(
  '/:id/subscription/plans',
  authenticate,
  [param('id').isUUID()],
  validateRequest,
  asyncHandler(async (_req, res) => {
    const plans = await subscriptionsService.getPlanConfigs();
    sendSuccess(res, { plans, provider: 'stripe' });
  }),
);

businessesRouter.post(
  '/:id/subscription/cancel',
  authenticate,
  requireRole('BUSINESS_OWNER', 'ADMIN'),
  [param('id').isUUID()],
  validateRequest,
  asyncHandler(async (req, res) => {
    await assertBusinessOwnerOrAdmin(req.params.id as string, req.user!.userId, req.user!.role);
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
    await assertBusinessOwnerOrAdmin(req.params.id as string, req.user!.userId, req.user!.role);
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
    body('billingType').optional().isIn(['one_time', 'recurring']),
    body('agreementAccepted')
      .custom((value) => value === true)
      .withMessage('Abonelik sözleşmesinin kabul edilmesi zorunludur'),
    body('agreementVersion').isString().trim().notEmpty(),
    body('successUrl').isString().notEmpty().custom(isAllowedReturnTarget),
    body('cancelUrl').isString().notEmpty().custom(isAllowedReturnTarget),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const businessId = req.params.id as string;
    await assertBusinessOwnerOrAdmin(businessId, req.user!.userId, req.user!.role);
    await assertSubscriptionPurchaseAllowed(businessId);
    const { plan, successUrl, cancelUrl } = req.body as { plan: string; successUrl: string; cancelUrl: string };
    const billingType: 'one_time' | 'recurring' =
      req.body.billingType === 'recurring' ? 'recurring' : 'one_time';

    // Recurring (aylık otomatik) HER ZAMAN aylık plan fiyatından çekilir
    const effectivePlan = billingType === 'recurring' ? 'MONTHLY' : plan;
    const planDef = await subscriptionsService.getPlanConfig(effectivePlan);
    if (!planDef) throw new AppError('Geçersiz plan', 400, ErrorCodes.BAD_REQUEST);

    let legalAcceptance: ReturnType<typeof requireCurrentLegalAcceptance>;
    try {
      legalAcceptance = requireCurrentLegalAcceptance({
        documentKey: 'BUSINESS_SUBSCRIPTION',
        accepted: req.body.agreementAccepted === true,
        version: req.body.agreementVersion,
      });
    } catch (error) {
      throw new AppError(
        error instanceof Error ? error.message : 'Güncel abonelik sözleşmesi zorunludur',
        422,
        ErrorCodes.VALIDATION_ERROR,
      );
    }

    const business = await prisma.business.findUnique({
      where: { id: businessId },
      include: { owner: { select: { email: true } } },
    });
    if (!business) throw new AppError('İşletme bulunamadı', 404, ErrorCodes.NOT_FOUND);

    // Eğer mobile özel scheme (exp/appointly) ise — backend proxy kullan
    const apiBase = getTrustedApiBaseUrl();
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
      plan: effectivePlan,
      amountKurus: planDef.amountKurus,
      currency: 'try',
      billingType,
      successUrl: wrapMobileUrl(successUrl, 'success'),
      cancelUrl:  wrapMobileUrl(cancelUrl,  'cancel'),
      customerEmail: business.owner?.email,
    });

    await prisma.legalAcceptance.create({
      data: {
        userId: req.user!.userId,
        businessId,
        documentKey: legalAcceptance.documentKey,
        documentVersion: legalAcceptance.documentVersion,
        ipAddress: req.ip,
        userAgent: req.get('user-agent'),
        planKey: effectivePlan,
        amountKurus: planDef.amountKurus,
        currency: 'TRY',
        billingType,
        paymentReference: result.externalId,
        context: {
          kdvIncluded: true,
        },
      },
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
    body('plan').optional().isIn(['MONTHLY', 'QUARTERLY', 'BIANNUAL', 'ANNUAL']),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const businessId = req.params.id as string;
    await assertBusinessOwnerOrAdmin(businessId, req.user!.userId, req.user!.role);
    const { sessionId } = req.body as { sessionId: string };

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

    let checkoutMetadata: ReturnType<typeof resolveCheckoutMetadata>;
    try {
      checkoutMetadata = resolveCheckoutMetadata(result.metadata, businessId);
    } catch (error) {
      throw new AppError(
        error instanceof Error ? error.message : 'Ödeme bilgileri geçersiz',
        400,
        ErrorCodes.BAD_REQUEST,
      );
    }

    await assertSubscriptionPurchaseAllowed(businessId);

    const plan = checkoutMetadata.plan;
    const planDef = await subscriptionsService.getPlanConfig(plan);
    if (!planDef) throw new AppError('Geçersiz plan', 400, ErrorCodes.BAD_REQUEST);

    // Çapraz doğrulama: Stripe'tan dönen tutar bizim plan tutarımızla eşleşmeli
    // (kullanıcı body'de plan='ANNUAL' yazıp ucuz session ile bypass edemesin)
    const stripeAmountKurus = result.amountPaidKurus;
    if (stripeAmountKurus !== planDef.amountKurus) {
      throw new AppError(
        `Ödenen tutar (${stripeAmountKurus / 100}₺) plan tutarıyla uyuşmuyor (${planDef.amountKurus / 100}₺)`,
        400,
        ErrorCodes.BAD_REQUEST,
      );
    }

    // Recurring mi? Stripe metadata/mode'undan oku (client'a güvenme)
    const isRecurring =
      checkoutMetadata.billingType === 'recurring' || result.mode === 'subscription';

    const sub = await subscriptionsService.create({
      businessId,
      plan: plan as SubscriptionPlan,
      price: planDef.amountKurus / 100,
      method: PaymentMethod.CARD,
      stripeSessionId: sessionId, // payment kaydı bu ID ile → idempotency anahtarı
      ...(isRecurring
        ? {
            isRecurring: true,
            stripeSubscriptionId: result.subscriptionId ?? undefined,
            stripeCustomerId: result.customerId ?? undefined,
          }
        : {}),
    });

    sendSuccess(res, sub, 200, 'Abonelik aktifleştirildi');
  }),
);

// ─── Sub-routers ──────────────────────────────────────────────────────────────
businessesRouter.use('/:businessId/services', servicesRouter);
businessesRouter.use('/:businessId/staff', staffRouter);
businessesRouter.use('/:businessId/service-categories', serviceCategoriesRouter);
businessesRouter.use('/:businessId/sections', sectionsRouter);
businessesRouter.use('/:businessId/resources', resourcesRouter);
businessesRouter.use('/:businessId/waitlist', waitlistRouter);
businessesRouter.use('/:businessId/products', productsRouter);
businessesRouter.use('/:businessId/coupons', couponsRouter);
businessesRouter.use('/:businessId/commissions', commissionsRouter);
businessesRouter.use('/:businessId/images', businessImagesRouter);
businessesRouter.use('/:businessId/portfolio', portfolioRouter);
businessesRouter.use('/:businessId/campaigns', campaignsRouter);
businessesRouter.use('/:businessId/social-links', socialLinksRouter);
businessesRouter.use('/:businessId/checkouts', checkoutRouter);
businessesRouter.use('/:businessId/expenses', expensesRouter);
businessesRouter.use('/:businessId/debts', debtsRouter);
businessesRouter.use('/:businessId/cash-report', cashReportRouter);
businessesRouter.use('/:businessId/feedback', feedbackRouter);
businessesRouter.use('/:businessId/customers', customersRouter);
businessesRouter.use('/:businessId/time-off', timeOffRouter);
businessesRouter.use('/:businessId/packages', packagesRouter);
// Isletme silme: dogrudan silinmez, admin onayli talep (bkz. deletion-requests).
businessesRouter.use('/:businessId/deletion-request', deletionRequestRouter);

// ─── Slug route EN SONA — diğer /:param route'larını gölgelemesin ─────────────
businessesRouter.get(
  '/:slug',
  slugParamValidator,
  validateRequest,
  businessesController.getBySlug,
);
