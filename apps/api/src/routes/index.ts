import { Router } from 'express';
import { prisma } from '@appointly/database';
import { asyncHandler, sendSuccess } from '../utils/errors.js';
import { appointmentsRouter } from '../modules/appointments/appointments.routes.js';
import { authRouter } from '../modules/auth/auth.routes.js';
import { businessesRouter } from '../modules/businesses/businesses.routes.js';
import { reviewsRouter } from '../modules/reviews/reviews.routes.js';
import { waitlistOfferRouter } from '../modules/waitlist/waitlist.routes.js';
import {
  deviceTokensRouter,
  notificationsRouter,
} from '../modules/notifications/notifications.routes.js';
import { uploadRouter } from '../modules/upload/upload.routes.js';
import { adminRouter } from '../modules/admin/admin.routes.js';
import { placesRouter } from '../modules/places/places.routes.js';
import { subscriptionsRouter } from '../modules/subscriptions/subscriptions.routes.js';
import { revenueCatWebhookRouter } from '../modules/subscriptions/revenuecat-webhook.routes.js';
import { iyzicoSubscriptionWebhookRouter } from '../modules/subscriptions/iyzico-subscription-webhook.routes.js';
import { subscriptionReturnRouter } from '../modules/businesses/subscription-return.routes.js';
import { subscriptionCheckoutRouter } from '../modules/subscriptions/subscription-checkout.routes.js';
import { planMonthsForKey } from '../modules/subscriptions/subscription-policy.js';
import { favoritesRouter } from '../modules/businesses/favorites.routes.js';
import { qrRouter } from '../modules/qr/qr.routes.js';
import { supportRouter } from '../modules/support/support.routes.js';
import { sectionPresetsRouter } from '../modules/sections/section-presets.routes.js';
import { staffPermissionsRouter } from '../modules/staff/staff-permissions.routes.js';
import { servicePresetsRouter } from '../modules/services/service-presets.routes.js';
import { googleCalendarRouter } from '../modules/calendar/google-calendar.routes.js';
import { metaWhatsAppWebhookRouter } from '../modules/whatsapp/meta-whatsapp-webhook.routes.js';
import { mobileReleaseRouter } from '../modules/mobile-release/mobile-release.routes.js';
import { enforceMobileVersion } from '../middleware/mobile-version.js';

export const router = Router();

/**
 * Saglik kontrolu + calisan surum.
 *
 * `commit` alani, dagitimin hangi kodu calistirdigini disaridan gorebilmek
 * icin var: bir duzeltmenin canliya inip inmedigi daha once ancak deneyerek
 * anlasilabiliyordu. Railway build sirasinda commit SHA'sini ortam
 * degiskeni olarak veriyor.
 */
router.get('/health', (_req, res) => {
  const commit =
    process.env.RAILWAY_GIT_COMMIT_SHA
    ?? process.env.GIT_COMMIT_SHA
    ?? process.env.SOURCE_COMMIT
    ?? null;
  res.json({
    status: 'ok',
    commit: commit ? commit.slice(0, 7) : null,
    timestamp: new Date().toISOString(),
  });
});

// Surum config'i force-update middleware'inden once acik kalmali ki eski
// uygulama magazaya yonlendirme bilgisini her zaman alabilsin.
router.use('/api/mobile', mobileReleaseRouter);
router.use(enforceMobileVersion);

router.get(
  '/api/categories',
  asyncHandler(async (_req, res) => {
    const categories = await prisma.businessCategory.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: 'asc' },
    });
    sendSuccess(res, categories);
  })
);

// Public abonelik planları (web fiyatlandırma sayfası için) — admin'den düzenlenen DB değerleri.
router.get(
  '/api/subscription-plans',
  asyncHandler(async (_req, res) => {
    const plans = await prisma.subscriptionPlanConfig.findMany({
      // TEST_DAILY yalnizca admin tarafindan canli yenileme testi icindir;
      // aktif edilse bile halka acik web fiyat listesine sizmamali.
      where: { isActive: true, key: { not: 'TEST_DAILY' } },
      orderBy: { sortOrder: 'asc' },
      select: { key: true, label: true, months: true, amountKurus: true },
    });
    sendSuccess(res, {
      plans: plans.map((plan) => ({
        ...plan,
        months: planMonthsForKey(plan.key),
      })),
    });
  })
);

router.get(
  '/api/platform-stats',
  asyncHandler(async (_req, res) => {
    const now = new Date();
    const [businessCount, appointmentCount, userCount] = await Promise.all([
      prisma.business.count({
        where: {
          isActive: true,
          isApproved: true,
          subscription: {
            status: { in: ['TRIALING', 'ACTIVE', 'CANCELLED'] },
            endDate: { gt: now },
          },
        },
      }),
      prisma.appointment.count(),
      prisma.user.count({ where: { isActive: true } }),
    ]);

    res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300, stale-while-revalidate=600');
    sendSuccess(res, { businessCount, appointmentCount, userCount });
  }),
);

router.use('/api/auth', authRouter);
router.use('/api/appointments', appointmentsRouter);
router.use('/api/reviews', reviewsRouter);
router.use('/api/waitlist-offers', waitlistOfferRouter);
router.use('/api/businesses', businessesRouter);
router.use('/api/notifications', notificationsRouter);
router.use('/api/device-tokens', deviceTokensRouter);
router.use('/api/upload', uploadRouter);
router.use('/api/admin', adminRouter);
router.use('/api/places', placesRouter);
router.use('/api/subscriptions', subscriptionsRouter);
router.use('/api/webhooks/revenuecat', revenueCatWebhookRouter);
router.use('/api/webhooks/iyzico/subscription', iyzicoSubscriptionWebhookRouter);
router.use('/api/webhooks/whatsapp/meta', metaWhatsAppWebhookRouter);
router.use('/api/subscription-return', subscriptionReturnRouter);
router.use('/api/subscription-checkout', subscriptionCheckoutRouter);
router.use('/api/favorites', favoritesRouter);
router.use('/api/qr', qrRouter);
router.use('/api/service-presets', servicePresetsRouter);
router.use('/api/section-presets', sectionPresetsRouter);
router.use('/api/staff-permissions', staffPermissionsRouter);
router.use('/api/support', supportRouter);
router.use('/api/support-tickets', supportRouter);
router.use('/api/calendar/google', googleCalendarRouter);
