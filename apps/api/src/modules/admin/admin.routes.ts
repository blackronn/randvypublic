import { Router } from 'express';
import { body, param, query } from 'express-validator';
import { authenticate, requireRole, validateRequest } from '../auth/auth.middleware.js';
import { adminController } from './admin.controller.js';
import { asyncHandler, sendSuccess } from '../../utils/errors.js';
import { subscriptionsService } from '../subscriptions/subscriptions.service.js';
import { qrService } from '../qr/qr.service.js';
import { prisma } from '@appointly/database';

export const adminRouter = Router();

adminRouter.use(authenticate, requireRole('ADMIN'));

adminRouter.get('/dashboard', adminController.getDashboard);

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
  [param('id').isUUID(), body('isActive').optional().isBoolean()],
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
    body('iconUrl').optional().isString(),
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
