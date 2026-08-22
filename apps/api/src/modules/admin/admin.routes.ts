import { Router } from 'express';
import { body, param, query } from 'express-validator';
import { prisma } from '@appointly/database';
import { DevicePlatform } from '@prisma/client';
import { adminController } from './admin.controller.js';
import { adminService } from './admin.service.js';
import { deletionRequestsService } from '../deletion-requests/deletion-requests.service.js';
import { authenticate, requireRole, validateRequest } from '../auth/auth.middleware.js';
import { AppError, asyncHandler, ErrorCodes, sendSuccess } from '../../utils/errors.js';
import { subscriptionsService } from '../subscriptions/subscriptions.service.js';
import { qrService } from '../qr/qr.service.js';
import { getSystemHealth } from './system-health.service.js';
import { mobileReleaseService } from '../mobile-release/mobile-release.service.js';
import { isValidAppVersion } from '../../utils/app-version.js';

export const adminRouter = Router();

adminRouter.use(authenticate, requireRole('ADMIN'));

adminRouter.get('/dashboard', adminController.getDashboard);

adminRouter.get(
  '/system-health',
  asyncHandler(async (_req, res) => {
    sendSuccess(res, await getSystemHealth());
  }),
);

adminRouter.get(
  '/mobile-release-policies',
  asyncHandler(async (_req, res) => {
    sendSuccess(res, await mobileReleaseService.listPolicies());
  }),
);

adminRouter.patch(
  '/mobile-release-policies/:platform',
  [
    param('platform').isIn(['ios', 'android']),
    body('minimumVersion')
      .optional()
      .custom((value) => typeof value === 'string' && isValidAppVersion(value)),
    body('latestVersion')
      .optional()
      .custom((value) => typeof value === 'string' && isValidAppVersion(value)),
    body('storeUrl')
      .optional()
      .trim()
      .isURL({ protocols: ['https'], require_protocol: true })
      .isLength({ max: 2048 }),
    body('forceUpdateTitle').optional().trim().isLength({ min: 3, max: 120 }),
    body('forceUpdateMessage').optional().trim().isLength({ min: 3, max: 500 }),
    body('recommendedUpdateEnabled').optional().isBoolean(),
    body('maintenanceMode').optional().isBoolean(),
    body('confirmMinimumVersionChange').optional().isBoolean(),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const platform = req.params.platform === 'ios' ? DevicePlatform.IOS : DevicePlatform.ANDROID;
    const updated = await mobileReleaseService.updatePolicy(
      platform,
      {
        minimumVersion: req.body.minimumVersion,
        latestVersion: req.body.latestVersion,
        storeUrl: req.body.storeUrl,
        forceUpdateTitle: req.body.forceUpdateTitle,
        forceUpdateMessage: req.body.forceUpdateMessage,
        recommendedUpdateEnabled: req.body.recommendedUpdateEnabled,
        maintenanceMode: req.body.maintenanceMode,
        confirmMinimumVersionChange: req.body.confirmMinimumVersionChange,
      },
      req.user!.userId,
    );
    sendSuccess(res, updated, 200, 'Mobil surum politikasi guncellendi');
  }),
);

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

    const total = payments.reduce((sum, payment) => sum + Number(payment.amount), 0);
    const monthlyMap = new Map<string, number>();
    for (const payment of payments) {
      const key = `${payment.createdAt.getFullYear()}-${String(payment.createdAt.getMonth() + 1).padStart(2, '0')}`;
      monthlyMap.set(key, (monthlyMap.get(key) ?? 0) + Number(payment.amount));
    }

    const byPlanMap = new Map<string, { count: number; amount: number }>();
    for (const payment of payments) {
      const key = payment.subscription?.plan ?? 'UNKNOWN';
      const current = byPlanMap.get(key) ?? { count: 0, amount: 0 };
      current.count += 1;
      current.amount += Number(payment.amount);
      byPlanMap.set(key, current);
    }

    sendSuccess(res, {
      range: { from, to },
      total,
      paymentCount: payments.length,
      monthly: Array.from(monthlyMap.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([month, amount]) => ({ month, amount })),
      byPlan: Array.from(byPlanMap.entries()).map(([plan, value]) => ({ plan, ...value })),
      recent: payments.slice(0, 20).map((payment) => ({
        id: payment.id,
        amount: Number(payment.amount),
        currency: payment.currency,
        method: payment.method,
        createdAt: payment.createdAt,
        business: payment.subscription?.business ?? null,
        plan: payment.subscription?.plan ?? null,
      })),
    });
  }),
);

adminRouter.get(
  '/abuse-reports',
  [
    query('status').optional().isIn(['OPEN', 'REVIEWING', 'RESOLVED', 'DISMISSED']),
    query('businessId').optional().isUUID(),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const result = await adminService.listAbuseReports({
      status: req.query.status as never,
      businessId: req.query.businessId as string | undefined,
    });
    sendSuccess(res, result);
  }),
);

adminRouter.patch(
  '/abuse-reports/:id',
  [param('id').isUUID(), body('status').isIn(['OPEN', 'REVIEWING', 'RESOLVED', 'DISMISSED'])],
  validateRequest,
  asyncHandler(async (req, res) => {
    const updated = await adminService.updateAbuseReport(
      req.params.id as string,
      req.body.status,
      req.user!.userId,
    );
    sendSuccess(res, updated, 200, 'Sikayet guncellendi');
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
    query('subscriptionStatus').optional().isIn(['trialing', 'active', 'cancelled', 'expired', 'none']),
    query('setupStatus').optional().isIn(['complete', 'partial', 'incomplete']),
  ],
  validateRequest,
  adminController.listBusinesses,
);

adminRouter.get('/businesses/:id', param('id').isUUID(), validateRequest, adminController.getBusiness);

// Isletmenin degisiklik gecmisi (BusinessAuditLog): kim, ne zaman, neyi degistirdi.
adminRouter.get(
  '/businesses/:id/audit-logs',
  [
    param('id').isUUID(),
    query('limit').optional().isInt({ min: 1, max: 200 }),
    query('cursor').optional().isUUID(),
    query('action').optional().isString().isLength({ max: 64 }),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const result = await adminService.listBusinessAuditLogs(req.params.id as string, {
      limit: req.query.limit ? Number(req.query.limit) : undefined,
      cursor: req.query.cursor as string | undefined,
      action: req.query.action as string | undefined,
    });
    sendSuccess(res, result);
  }),
);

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
    body('googleReviewUrl').optional({ values: 'null' }).trim().isURL({
      protocols: ['https'],
      require_protocol: true,
    }).isLength({ max: 2048 }),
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

adminRouter.delete('/businesses/:id', param('id').isUUID(), validateRequest, adminController.deleteBusiness);

adminRouter.post(
  '/businesses/:id/subscription/cancel',
  [param('id').isUUID(), body('note').trim().isLength({ min: 3, max: 500 })],
  validateRequest,
  asyncHandler(async (req, res) => {
    const businessId = req.params.id as string;
    const sub = await subscriptionsService.cancel(businessId);
    await adminService.recordSubscriptionLifecycleAction(
      businessId, sub.id, 'subscription.cancelled.by-admin', req.body.note, req.user!.userId,
    );
    sendSuccess(res, sub, 200, 'Abonelik iptal edildi');
  }),
);

adminRouter.post(
  '/businesses/:id/subscription/reactivate',
  [param('id').isUUID(), body('note').trim().isLength({ min: 3, max: 500 })],
  validateRequest,
  asyncHandler(async (req, res) => {
    const businessId = req.params.id as string;
    const sub = await subscriptionsService.reactivate(businessId);
    await adminService.recordSubscriptionLifecycleAction(
      businessId, sub.id, 'subscription.reactivated.by-admin', req.body.note, req.user!.userId,
    );
    sendSuccess(res, sub, 200, 'Abonelik yeniden aktiflesti');
  }),
);

adminRouter.post(
  '/businesses/:id/subscription/manual-grant',
  [
    param('id').isUUID(),
    body('months').isInt().custom((value) => [1, 3, 6, 12].includes(Number(value))),
    body('amount').isFloat({ min: 0, max: 10_000_000 }),
    body('paymentMethod').isIn(['CASH', 'ONLINE', 'OTHER']),
    body('isFree').isBoolean(),
    body('note').trim().isLength({ min: 3, max: 500 }),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    if (!req.body.isFree && Number(req.body.amount) <= 0) {
      throw new AppError('Ücretli abonelikte tahsil edilen tutar sıfırdan büyük olmalıdır', 400, ErrorCodes.BAD_REQUEST);
    }
    const sub = await adminService.grantManualSubscription(
      req.params.id as string,
      {
        months: Number(req.body.months),
        amount: Number(req.body.amount),
        paymentMethod: req.body.paymentMethod,
        isFree: req.body.isFree,
        note: req.body.note,
      },
      req.user!.userId,
    );
    sendSuccess(res, sub, 201, 'Manuel abonelik tanımlandı');
  }),
);

adminRouter.patch(
  '/businesses/:id/subscription',
  [
    param('id').isUUID(),
    body('endDate').isISO8601(),
    body('note').trim().isLength({ min: 3, max: 500 }),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const sub = await adminService.setSubscriptionEndDate(
      req.params.id as string,
      new Date(req.body.endDate),
      req.body.note,
      req.user!.userId,
    );
    sendSuccess(res, sub, 200, 'Abonelik bitis tarihi guncellendi');
  }),
);

adminRouter.post(
  '/businesses/:id/subscription/adjust',
  [
    param('id').isUUID(),
    body('unit').isIn(['DAYS', 'MONTHS']),
    body('value').isInt({ min: -3650, max: 3650 }).custom((value) => Number(value) !== 0),
    body('note').trim().isLength({ min: 3, max: 500 }),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const sub = await adminService.adjustSubscriptionDuration(
      req.params.id as string,
      req.body.unit,
      Number(req.body.value),
      req.body.note,
      req.user!.userId,
    );
    sendSuccess(res, sub, 200, 'Abonelik süresi güncellendi');
  }),
);

adminRouter.post(
  '/businesses/:id/subscription/terminate',
  [param('id').isUUID(), body('note').trim().isLength({ min: 3, max: 500 })],
  validateRequest,
  asyncHandler(async (req, res) => {
    const sub = await adminService.terminateManagedSubscription(
      req.params.id as string,
      req.body.note,
      req.user!.userId,
    );
    sendSuccess(res, sub, 200, 'Abonelik hemen sonlandırıldı');
  }),
);

adminRouter.post(
  '/businesses/:id/trial/start',
  [param('id').isUUID(), body('days').isInt({ min: 1, max: 90 }), body('note').optional().isString()],
  validateRequest,
  asyncHandler(async (req, res) => {
    const result = await adminService.startTrial(
      req.params.id as string,
      { days: Number(req.body.days), note: req.body.note ?? null },
      req.user!.userId,
    );
    sendSuccess(res, result, 200, 'Deneme sureci baslatildi');
  }),
);

adminRouter.post(
  '/businesses/:id/trial/extend',
  [param('id').isUUID(), body('days').isInt({ min: 1, max: 90 }), body('note').optional().isString()],
  validateRequest,
  asyncHandler(async (req, res) => {
    const result = await adminService.extendTrial(
      req.params.id as string,
      { days: Number(req.body.days), note: req.body.note ?? null },
      req.user!.userId,
    );
    sendSuccess(res, result, 200, 'Deneme suresi uzatildi');
  }),
);

adminRouter.post(
  '/businesses/:id/trial/end',
  [param('id').isUUID()],
  validateRequest,
  asyncHandler(async (req, res) => {
    const result = await adminService.endTrial(req.params.id as string, req.user!.userId);
    sendSuccess(res, result, 200, 'Deneme sureci sonlandirildi');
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
    body('website').optional({ values: 'falsy' }).isURL({ protocols: ['http', 'https'], require_protocol: true }),
    body('googlePlaceId').optional({ values: 'falsy' }).isString(),
    body('address.street').trim().notEmpty(),
    body('address.city').trim().notEmpty(),
    body('address.district').optional({ values: 'falsy' }).isString(),
    body('address.latitude').optional({ values: 'null' }).isFloat({ min: -90, max: 90 }),
    body('address.longitude').optional({ values: 'null' }).isFloat({ min: -180, max: 180 }),
    body('address.postalCode').optional({ values: 'falsy' }).isString(),
  ],
  validateRequest,
  adminController.createBusiness,
);

adminRouter.get(
  '/payments',
  [
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('status').optional().isIn(['SUCCESS', 'FAILED', 'PENDING']),
    query('method').optional().isIn(['CARD', 'CASH', 'ONLINE', 'OTHER']),
    query('businessId').optional().isUUID(),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const result = await adminService.listPayments({
      page: req.query.page ? Number(req.query.page) : undefined,
      limit: req.query.limit ? Number(req.query.limit) : undefined,
      status: req.query.status as never,
      method: req.query.method as never,
      businessId: req.query.businessId as string | undefined,
    });
    sendSuccess(res, result);
  }),
);

adminRouter.get(
  '/payment-failures',
  [
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('businessId').optional().isUUID(),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const result = await adminService.listPayments({
      page: req.query.page ? Number(req.query.page) : undefined,
      limit: req.query.limit ? Number(req.query.limit) : undefined,
      status: 'FAILED' as never,
      businessId: req.query.businessId as string | undefined,
    });
    sendSuccess(res, result);
  }),
);

adminRouter.post(
  '/payments/:id/refund',
  [param('id').isUUID()],
  validateRequest,
  asyncHandler(async (req, res) => {
    const result = await adminService.refundPayment(req.params.id as string, req.user!.userId);
    sendSuccess(res, result, 200, 'Odeme iade edildi');
  }),
);

adminRouter.get(
  '/support-tickets',
  [
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('status').optional().isIn(['OPEN', 'IN_PROGRESS', 'WAITING_FOR_CUSTOMER', 'RESOLVED', 'CLOSED']),
    query('priority').optional().isIn(['LOW', 'MEDIUM', 'HIGH', 'URGENT']),
    query('businessId').optional().isUUID(),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const result = await adminService.listSupportTickets({
      page: req.query.page ? Number(req.query.page) : undefined,
      limit: req.query.limit ? Number(req.query.limit) : undefined,
      status: req.query.status as never,
      priority: req.query.priority as never,
      businessId: req.query.businessId as string | undefined,
    });
    sendSuccess(res, result);
  }),
);

adminRouter.patch(
  '/support-tickets/:id',
  [
    param('id').isUUID(),
    body('status').optional().isIn(['OPEN', 'IN_PROGRESS', 'WAITING_FOR_CUSTOMER', 'RESOLVED', 'CLOSED']),
    body('priority').optional().isIn(['LOW', 'MEDIUM', 'HIGH', 'URGENT']),
    body('assigneeAdminId').optional({ values: 'null' }).isUUID(),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const result = await adminService.updateSupportTicket(
      req.params.id as string,
      {
        status: req.body.status,
        priority: req.body.priority,
        assigneeAdminId: req.body.assigneeAdminId ?? undefined,
      },
      req.user!.userId,
    );
    sendSuccess(res, result, 200, 'Destek kaydi guncellendi');
  }),
);

// ─── Isletme silme talepleri ─────────────────────────────────────────────────
// Isletme sahibi dogrudan silemez; talep burada onaylanir/reddedilir.
// NOT: '/pending-count' rotasi '/:id' rotasindan ONCE tanimli olmali.
adminRouter.get(
  '/deletion-requests/pending-count',
  asyncHandler(async (_req, res) => {
    sendSuccess(res, { count: await deletionRequestsService.pendingCount() });
  }),
);

adminRouter.get(
  '/deletion-requests',
  [
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('status').optional().isIn(['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED']),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const result = await deletionRequestsService.listForAdmin({
      page: req.query.page ? Number(req.query.page) : undefined,
      limit: req.query.limit ? Number(req.query.limit) : undefined,
      status: req.query.status as never,
    });
    sendSuccess(res, result);
  }),
);

adminRouter.patch(
  '/deletion-requests/:id',
  [
    param('id').isUUID(),
    body('action').isIn(['approve', 'reject']),
    body('note').optional({ values: 'null' }).isString().trim().isLength({ max: 1000 }),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const result = await deletionRequestsService.resolve(
      req.params.id as string,
      req.user!.userId,
      req.body.action,
      req.body.note ?? null,
    );
    sendSuccess(
      res,
      result,
      200,
      req.body.action === 'approve' ? 'Talep onaylandı, işletme silindi' : 'Talep reddedildi',
    );
  }),
);

adminRouter.get(
  '/notes',
  [query('businessId').optional().isUUID(), query('supportTicketId').optional().isUUID()],
  validateRequest,
  asyncHandler(async (req, res) => {
    const result = await adminService.listNotes({
      businessId: req.query.businessId as string | undefined,
      supportTicketId: req.query.supportTicketId as string | undefined,
    });
    sendSuccess(res, result);
  }),
);

adminRouter.post(
  '/notes',
  [
    body('businessId').optional().isUUID(),
    body('supportTicketId').optional().isUUID(),
    body('body').trim().notEmpty().isLength({ max: 5000 }),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const result = await adminService.createNote(
      {
        businessId: req.body.businessId,
        supportTicketId: req.body.supportTicketId,
        body: req.body.body,
      },
      req.user!.userId,
    );
    sendSuccess(res, result, 201, 'Not eklendi');
  }),
);

adminRouter.get(
  '/audit-logs',
  [
    query('businessId').optional().isUUID(),
    query('supportTicketId').optional().isUUID(),
    query('limit').optional().isInt({ min: 1, max: 200 }),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const result = await adminService.listAuditLogs({
      businessId: req.query.businessId as string | undefined,
      supportTicketId: req.query.supportTicketId as string | undefined,
      limit: req.query.limit ? Number(req.query.limit) : undefined,
    });
    sendSuccess(res, result);
  }),
);

adminRouter.get(
  '/message-logs',
  [
    query('businessId').optional().isUUID(),
    query('channel').optional().isIn(['IN_APP', 'PUSH', 'SMS', 'EMAIL', 'SYSTEM']),
    query('limit').optional().isInt({ min: 1, max: 200 }),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const result = await adminService.listMessageLogs({
      businessId: req.query.businessId as string | undefined,
      channel: req.query.channel as never,
      limit: req.query.limit ? Number(req.query.limit) : undefined,
    });
    sendSuccess(res, result);
  }),
);

adminRouter.post(
  '/broadcasts',
  [
    body('title').trim().notEmpty().isLength({ max: 150 }),
    body('body').trim().notEmpty().isLength({ max: 5000 }),
    body('targetRole').optional().isIn(['ALL', 'CUSTOMER', 'BUSINESS_OWNER', 'STAFF', 'ADMIN']),
    body('sendPush').optional().isBoolean(),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const result = await adminService.sendBroadcast(
      {
        title: req.body.title,
        body: req.body.body,
        targetRole: req.body.targetRole,
        sendPush: req.body.sendPush,
      },
      req.user!.userId,
    );
    sendSuccess(res, result, 200, 'Duyuru gonderildi');
  }),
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
    body('newPassword').optional().isString().isLength({ min: 8, max: 100 }),
  ],
  validateRequest,
  adminController.updateUser,
);

adminRouter.delete('/users/:id', param('id').isUUID(), validateRequest, adminController.deleteUser);

adminRouter.post('/users/:id/reset-password', param('id').isUUID(), validateRequest, adminController.sendPasswordReset);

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

adminRouter.patch(
  '/appointments/:id/status',
  [param('id').isUUID(), body('status').isIn(['CONFIRMED', 'CANCELLED_BY_BUSINESS', 'COMPLETED', 'NO_SHOW'])],
  validateRequest,
  asyncHandler(async (req, res) => {
    const updated = await adminService.updateAppointmentStatus(req.params.id as string, req.body.status);
    sendSuccess(res, updated, 200, 'Randevu guncellendi');
  }),
);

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
    sendSuccess(res, updated, 200, req.body.isVisible ? 'Yorum gorunur yapildi' : 'Yorum gizlendi');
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

adminRouter.delete('/categories/:id', param('id').isUUID(), validateRequest, adminController.deleteCategory);

adminRouter.get(
  '/subscription-plans',
  asyncHandler(async (_req, res) => {
    const plans = await subscriptionsService.getAllPlanConfigs();
    sendSuccess(res, plans);
  }),
);

adminRouter.put(
  '/subscription-plans/:key',
  [
    param('key').isIn(['TEST_DAILY', 'MONTHLY', 'QUARTERLY', 'BIANNUAL', 'ANNUAL']),
    body('amountKurus').optional().isInt({ min: 0 }),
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
    sendSuccess(res, updated, 200, 'Plan guncellendi');
  }),
);

adminRouter.get(
  '/qr-codes',
  asyncHandler(async (_req, res) => {
    sendSuccess(res, await qrService.listAll());
  }),
);

adminRouter.post(
  '/qr-codes/batch',
  body('count').isInt({ min: 1, max: 500 }),
  validateRequest,
  asyncHandler(async (req, res) => {
    const codes = await qrService.createBatch(Number(req.body.count));
    sendSuccess(res, { codes }, 201, `${codes.length} QR kod uretildi`);
  }),
);

adminRouter.put(
  '/qr-codes/:code',
  [param('code').isString().trim().notEmpty(), body('businessId').optional({ values: 'null' }).isUUID()],
  validateRequest,
  asyncHandler(async (req, res) => {
    const updated = await qrService.assign(req.params.code as string, req.body.businessId ?? null);
    sendSuccess(res, updated, 200, 'QR kod guncellendi');
  }),
);

adminRouter.put(
  '/qr-codes/:code/review-url',
  [
    param('code').isString().trim().notEmpty(),
    body('googleReviewUrl').optional({ values: 'null' }).trim().isURL({
      protocols: ['https'],
      require_protocol: true,
    }).isLength({ max: 2048 }),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const updated = await qrService.setReviewUrl(req.params.code as string, req.body.googleReviewUrl ?? null, req.user?.userId);
    sendSuccess(res, updated, 200, 'Google yorum linki guncellendi');
  }),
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
