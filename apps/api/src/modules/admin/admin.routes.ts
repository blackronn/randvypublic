import { Router } from 'express';
import { body, param, query } from 'express-validator';
import { authenticate, requireRole, validateRequest } from '../auth/auth.middleware.js';
import { adminController } from './admin.controller.js';
import { adminService } from './admin.service.js';
import { asyncHandler, sendSuccess } from '../../utils/errors.js';
import { subscriptionsService } from '../subscriptions/subscriptions.service.js';
import { qrService } from '../qr/qr.service.js';
import { getSystemHealth } from './system-health.service.js';
import { prisma } from '@appointly/database';

export const adminRouter = Router();

adminRouter.use(authenticate, requireRole('ADMIN'));

adminRouter.get('/dashboard', adminController.getDashboard);

// ─── Sistem Durumu ───────────────────────────────────────────────────────────
// Neon/Stripe/Resend/R2 canlı ping + Vercel/Cloudflare status sayfaları.
adminRouter.get(
  '/system-health',
  asyncHandler(async (_req, res) => {
    sendSuccess(res, await getSystemHealth());
  }),
);

// ─── Gelir Raporu ────────────────────────────────────────────────────────────
// GET /api/admin/revenue?from=2026-01-01&to=2026-12-31
// Toplam, aylık kırılım, plan kırılımı, son ödemeler
adminRouter.get(
  '/revenue',
  [
    query('from').optional().matches(/^\d{4}-\d{2}-\d{2}$/),
    query('to').optional().matches(/^\d{4}-\d{2}-\d{2}$/),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const now = new Date();
    const defaultFrom = new Date(now.getFullYear(), now.getMonth() - 11, 1);
    const from = req.query.from ? new Date(`${req.query.from}T00:00:00`) : defaultFrom;
    const to = req.query.to ? new Date(`${req.query.to}T23:59:59`) : now;

    const payments = await prisma.payment.findMany({
      where: { status: 'SUCCESS', createdAt: { gte: from, lte: to } },
      include: {
        subscription: {
          select: { plan: true, business: { select: { name: true, slug: true } } },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const total = payments.reduce((s, p) => s + Number(p.amount), 0);

    // Aylık kırılım (YYYY-MM)
    const monthlyMap = new Map<string, number>();
    for (const p of payments) {
      const key = `${p.createdAt.getFullYear()}-${String(p.createdAt.getMonth() + 1).padStart(2, '0')}`;
      monthlyMap.set(key, (monthlyMap.get(key) ?? 0) + Number(p.amount));
    }
    const monthly = Array.from(monthlyMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, amount]) => ({ month, amount }));

    // Plan kırılımı
    const planMap = new Map<string, { count: number; amount: number }>();
    for (const p of payments) {
      const plan = p.subscription?.plan ?? 'UNKNOWN';
      const cur = planMap.get(plan) ?? { count: 0, amount: 0 };
      cur.count += 1;
      cur.amount += Number(p.amount);
      planMap.set(plan, cur);
    }
    const byPlan = Array.from(planMap.entries()).map(([plan, v]) => ({ plan, ...v }));

    // Son 20 ödeme
    const recent = payments.slice(0, 20).map((p) => ({
      id: p.id,
      amount: Number(p.amount),
      currency: p.currency,
      method: p.method,
      createdAt: p.createdAt,
      business: p.subscription?.business ?? null,
      plan: p.subscription?.plan ?? null,
    }));

    sendSuccess(res, {
      range: { from, to },
      total,
      paymentCount: payments.length,
      monthly,
      byPlan,
      recent,
    });
  }),
);

// ─── Şikayet (Abuse Report) İskeleti ─────────────────────────────────────────
// Basit MVP: kullanıcı bir işletmeyi şikayet eder (yorum/spam/sahte/içerik vs).
// İlk aşamada DB tablosu yok; in-memory bir array tutuyoruz. (DB modeli sonra eklenecek.)
// NOT: Bu MVP iskelet; üretim için Prisma modeli ve kalıcı saklama gerekli.
const abuseReports: Array<{
  id: string;
  createdAt: Date;
  reporterUserId: string | null;
  targetBusinessId: string;
  reason: string;
  details?: string;
  status: 'open' | 'reviewing' | 'resolved' | 'dismissed';
}> = [];

adminRouter.get('/abuse-reports', asyncHandler(async (_req, res) => {
  sendSuccess(res, abuseReports.slice().reverse());
}));

adminRouter.patch(
  '/abuse-reports/:id',
  [param('id').isUUID(), body('status').isIn(['open', 'reviewing', 'resolved', 'dismissed'])],
  validateRequest,
  asyncHandler(async (req, res) => {
    const r = abuseReports.find((x) => x.id === req.params.id);
    if (!r) return sendSuccess(res, null, 404, 'Bulunamadı');
    r.status = req.body.status;
    sendSuccess(res, r);
  }),
);

adminRouter.get(
  '/businesses',
  [
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('search').optional().isString(),
    query('status').optional().isIn(['unapproved', 'pending', 'verified', 'inactive']),
    query('categoryId').optional().isUUID(),
    query('city').optional().isString(),
  ],
  validateRequest,
  adminController.listBusinesses,
);

adminRouter.get('/businesses/:id', param('id').isUUID(), validateRequest, adminController.getBusiness);

adminRouter.patch(
  '/businesses/:id',
  [
    param('id').isUUID(),
    body('isVerified').optional().isBoolean(),
    body('isActive').optional().isBoolean(),
    body('isApproved').optional().isBoolean(),
    body('name').optional().trim().notEmpty().isLength({ max: 200 }),
    body('description').optional({ values: 'null' }).isString().isLength({ max: 2000 }),
    body('categoryId').optional().isUUID(),
    body('phone').optional().trim().notEmpty(),
    body('email').optional({ values: 'null' }).isEmail(),
    body('website').optional({ values: 'null' }).isString(),
    body('googleReviewUrl').optional({ values: 'null' }).isString(),
    body('address').optional().isObject(),
    body('address.street').optional().trim().notEmpty(),
    body('address.city').optional().trim().notEmpty(),
    body('address.district').optional({ values: 'null' }).isString(),
    body('address.postalCode').optional({ values: 'null' }).isString(),
    body('address.latitude').optional().isFloat({ min: -90, max: 90 }),
    body('address.longitude').optional().isFloat({ min: -180, max: 180 }),
  ],
  validateRequest,
  adminController.updateBusiness,
);

adminRouter.delete(
  '/businesses/:id',
  param('id').isUUID(),
  validateRequest,
  adminController.deleteBusiness,
);

adminRouter.get(
  '/users',
  [
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('search').optional().isString(),
    query('role').optional().isIn(['CUSTOMER', 'BUSINESS_OWNER', 'STAFF', 'ADMIN']),
  ],
  validateRequest,
  adminController.listUsers,
);

adminRouter.patch(
  '/users/:id',
  [
    param('id').isUUID(),
    body('isActive').optional().isBoolean(),
    body('role').optional().isIn(['CUSTOMER', 'BUSINESS_OWNER', 'STAFF']),
    body('firstName').optional().trim().notEmpty().isLength({ max: 100 }),
    body('lastName').optional().trim().notEmpty().isLength({ max: 100 }),
    body('email').optional().isEmail().normalizeEmail(),
    body('newPassword').optional().isString().isLength({ min: 8, max: 100 })
      .withMessage('Şifre en az 8 karakter olmalı'),
  ],
  validateRequest,
  adminController.updateUser,
);

adminRouter.delete(
  '/users/:id',
  param('id').isUUID(),
  validateRequest,
  adminController.deleteUser,
);

adminRouter.post(
  '/users/:id/reset-password',
  param('id').isUUID(),
  validateRequest,
  adminController.sendPasswordReset,
);

adminRouter.get(
  '/appointments',
  [
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('status').optional().isString(),
    query('businessId').optional().isUUID(),
    query('from').optional().isISO8601(),
    query('to').optional().isISO8601(),
  ],
  validateRequest,
  adminController.listAppointments,
);

// Admin randevu durumu değiştirir (iptal/onay/tamamlandı/gelmedi)
adminRouter.patch(
  '/appointments/:id/status',
  [
    param('id').isUUID(),
    body('status').isIn(['CONFIRMED', 'CANCELLED_BY_BUSINESS', 'COMPLETED', 'NO_SHOW']),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const updated = await adminService.updateAppointmentStatus(
      req.params.id as string,
      req.body.status,
    );
    sendSuccess(res, updated, 200, 'Randevu güncellendi');
  }),
);

// ─── Yorum moderasyonu ────────────────────────────────────────────────────────
adminRouter.get(
  '/reviews',
  [
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('search').optional().isString(),
    query('rating').optional().isInt({ min: 1, max: 5 }),
    query('businessId').optional().isUUID(),
    query('hidden').optional().isBoolean(),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const result = await adminService.listReviews({
      page: req.query.page ? Number(req.query.page) : undefined,
      limit: req.query.limit ? Number(req.query.limit) : undefined,
      search: req.query.search as string | undefined,
      rating: req.query.rating ? Number(req.query.rating) : undefined,
      businessId: req.query.businessId as string | undefined,
      hidden: req.query.hidden !== undefined ? req.query.hidden === 'true' : undefined,
    });
    sendSuccess(res, result);
  }),
);

adminRouter.patch(
  '/reviews/:id',
  [param('id').isUUID(), body('isVisible').isBoolean()],
  validateRequest,
  asyncHandler(async (req, res) => {
    const updated = await adminService.setReviewVisibility(req.params.id as string, req.body.isVisible);
    sendSuccess(res, updated, 200, req.body.isVisible ? 'Yorum görünür yapıldı' : 'Yorum gizlendi');
  }),
);

adminRouter.delete(
  '/reviews/:id',
  param('id').isUUID(),
  validateRequest,
  asyncHandler(async (req, res) => {
    await adminService.deleteReview(req.params.id as string);
    sendSuccess(res, null, 200, 'Yorum silindi');
  }),
);

// ─── Abonelik yönetimi (admin) ────────────────────────────────────────────────
// İptal / yeniden aktifleştir / bitiş tarihi düzenle — hepsi businessId üzerinden.
adminRouter.post(
  '/businesses/:id/subscription/cancel',
  param('id').isUUID(),
  validateRequest,
  asyncHandler(async (req, res) => {
    const sub = await subscriptionsService.cancel(req.params.id as string);
    sendSuccess(res, sub, 200, 'Abonelik iptal edildi (süre sonuna kadar erişim devam eder)');
  }),
);

adminRouter.post(
  '/businesses/:id/subscription/reactivate',
  param('id').isUUID(),
  validateRequest,
  asyncHandler(async (req, res) => {
    const sub = await subscriptionsService.reactivate(req.params.id as string);
    sendSuccess(res, sub, 200, 'Abonelik yeniden aktifleştirildi');
  }),
);

adminRouter.patch(
  '/businesses/:id/subscription',
  [param('id').isUUID(), body('endDate').isISO8601()],
  validateRequest,
  asyncHandler(async (req, res) => {
    const sub = await adminService.setSubscriptionEndDate(
      req.params.id as string,
      new Date(req.body.endDate),
    );
    sendSuccess(res, sub, 200, 'Abonelik bitiş tarihi güncellendi');
  }),
);

adminRouter.post(
  '/businesses',
  [
    body('ownerFirstName').trim().notEmpty(),
    body('ownerLastName').trim().notEmpty(),
    body('ownerEmail').isEmail().normalizeEmail(),
    body('ownerPhone').optional({ values: 'falsy' }).isString(),
    body('name').trim().notEmpty().isLength({ max: 200 }),
    body('description').optional({ values: 'falsy' }).isString().isLength({ max: 2000 }),
    body('categoryId').isUUID(),
    body('phone').trim().notEmpty(),
    body('email').optional({ values: 'falsy' }).isEmail(),
    body('website').optional({ values: 'falsy' }).isURL(),
    body('googlePlaceId').optional({ values: 'falsy' }).isString(),
    body('address.street').trim().notEmpty(),
    body('address.city').trim().notEmpty(),
    body('address.district').optional({ values: 'falsy' }).isString(),
    body('address.latitude').isFloat({ min: -90, max: 90 }),
    body('address.longitude').isFloat({ min: -180, max: 180 }),
    body('address.postalCode').optional({ values: 'falsy' }).isString(),
  ],
  validateRequest,
  adminController.createBusiness,
);

adminRouter.get('/categories', adminController.listCategories);

adminRouter.post(
  '/categories',
  [
    body('name').trim().notEmpty(),
    body('slug').trim().notEmpty(),
    body('iconUrl').optional().isString(),
    body('parentId').optional().isUUID(),
    body('sortOrder').optional().isInt(),
  ],
  validateRequest,
  adminController.createCategory,
);

adminRouter.put(
  '/categories/:id',
  [
    param('id').isUUID(),
    body('name').optional().trim().notEmpty(),
    body('slug').optional().trim().notEmpty(),
    body('iconUrl').optional({ values: 'null' }).isString(),
    body('isActive').optional().isBoolean(),
    body('sortOrder').optional().isInt(),
  ],
  validateRequest,
  adminController.updateCategory,
);

adminRouter.delete(
  '/categories/:id',
  param('id').isUUID(),
  validateRequest,
  adminController.deleteCategory,
);

adminRouter.delete(
  '/qr-codes/:code',
  param('code').isString().trim().notEmpty(),
  validateRequest,
  asyncHandler(async (req, res) => {
    await qrService.remove(req.params.code as string);
    sendSuccess(res, null, 200, 'QR kod silindi');
  }),
);

// ─── Abonelik plan fiyatları (admin düzenler) ─────────────────────────────────
adminRouter.get(
  '/subscription-plans',
  asyncHandler(async (_req, res) => {
    const plans = await subscriptionsService.getAllPlanConfigs();
    sendSuccess(res, plans);
  }),
);

// ─── QR kodlar (baskı-öncesi üretim + sahada işletme atama) ──────────────────
adminRouter.get(
  '/qr-codes',
  asyncHandler(async (_req, res) => {
    sendSuccess(res, await qrService.listAll());
  }),
);

adminRouter.post(
  '/qr-codes/batch',
  body('count').isInt({ min: 1, max: 500 }).withMessage('Adet 1-500 arası olmalı'),
  validateRequest,
  asyncHandler(async (req, res) => {
    const codes = await qrService.createBatch(Number(req.body.count));
    sendSuccess(res, { codes }, 201, `${codes.length} QR kod üretildi`);
  }),
);

adminRouter.put(
  '/qr-codes/:code',
  [
    param('code').isString().trim().notEmpty(),
    body('businessId').optional({ values: 'null' }).isUUID(),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const updated = await qrService.assign(req.params.code as string, req.body.businessId ?? null);
    sendSuccess(res, updated, 200, 'QR kod güncellendi');
  }),
);

// Afişteki 2. QR'ın hedefi: atanmış işletmenin Google yorum linki (null → kaldır)
adminRouter.put(
  '/qr-codes/:code/review-url',
  [
    param('code').isString().trim().notEmpty(),
    body('googleReviewUrl')
      .optional({ values: 'null' })
      .trim()
      .isURL({ protocols: ['https', 'http'], require_protocol: true })
      .withMessage('Geçerli bir link girin (https://... )'),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const updated = await qrService.setReviewUrl(
      req.params.code as string,
      req.body.googleReviewUrl ?? null,
    );
    sendSuccess(res, updated, 200, 'Google yorum linki güncellendi');
  }),
);

adminRouter.put(
  '/subscription-plans/:key',
  [
    param('key').isIn(['MONTHLY', 'QUARTERLY', 'BIANNUAL', 'ANNUAL']),
    body('amountKurus').optional().isInt({ min: 0 }).withMessage('Fiyat (kuruş) 0 veya üzeri tam sayı olmalı'),
    body('label').optional().trim().notEmpty(),
    body('isActive').optional().isBoolean(),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const updated = await subscriptionsService.updatePlanConfig(req.params.key as string, {
      amountKurus: req.body.amountKurus,
      label: req.body.label,
      isActive: req.body.isActive,
    });
    sendSuccess(res, updated, 200, 'Plan güncellendi');
  }),
);
