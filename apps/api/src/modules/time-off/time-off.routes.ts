import { Router } from 'express';
import { body, param, query } from 'express-validator';
import { prisma } from '@appointly/database';
import { authenticate, requireRole, validateRequest } from '../auth/auth.middleware.js';
import { asyncHandler, sendSuccess, AppError, ErrorCodes } from '../../utils/errors.js';
import { assertBusinessOwnerOrAdmin } from '../../lib/business-access.js';
import { parseDateOnlyUtc } from '../../utils/time.js';

export const timeOffRouter = Router({ mergeParams: true });

// ─── Listele ────────────────────────────────────────────────────────────────
// GET /api/businesses/:businessId/time-off?from=2026-06-01&to=2026-12-31
timeOffRouter.get(
  '/',
  authenticate,
  [
    param('businessId').isUUID(),
    query('from').optional().matches(/^\d{4}-\d{2}-\d{2}$/),
    query('to').optional().matches(/^\d{4}-\d{2}-\d{2}$/),
    query('staffId').optional().isUUID(),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const { businessId } = req.params as { businessId: string };
    const { from, to, staffId } = req.query as { from?: string; to?: string; staffId?: string };

    // Yetki: izin bilgisi gizlilik içerir (kim ne zaman müsait değil) — sadece sahibi/admin.
    await assertBusinessOwnerOrAdmin(businessId, req.user!.userId, req.user!.role);

    const where: any = { businessId };
    if (staffId) where.staffId = staffId;
    if (from || to) {
      where.AND = [];
      if (to)   where.AND.push({ startDate: { lte: parseDateOnlyUtc(to) } });
      if (from) where.AND.push({ endDate:   { gte: parseDateOnlyUtc(from) } });
    }

    const items = await prisma.timeOff.findMany({
      where,
      include: {
        staff: { select: { id: true, firstName: true, lastName: true, color: true } },
      },
      orderBy: { startDate: 'asc' },
    });

    sendSuccess(res, items);
  }),
);

// ─── Oluştur ─────────────────────────────────────────────────────────────────
// POST /api/businesses/:businessId/time-off
// Body: { staffId?, startDate, endDate, reason? }
timeOffRouter.post(
  '/',
  authenticate,
  requireRole('BUSINESS_OWNER', 'ADMIN'),
  [
    param('businessId').isUUID(),
    body('staffId').optional({ nullable: true }).isUUID(),
    body('startDate').matches(/^\d{4}-\d{2}-\d{2}$/),
    body('endDate').matches(/^\d{4}-\d{2}-\d{2}$/),
    body('reason').optional({ nullable: true }).isString().isLength({ max: 200 }),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const { businessId } = req.params as { businessId: string };
    const { staffId, startDate, endDate, reason } = req.body as {
      staffId?: string | null;
      startDate: string;
      endDate: string;
      reason?: string | null;
    };

    await assertBusinessOwnerOrAdmin(businessId, req.user!.userId, req.user!.role);

    const start = parseDateOnlyUtc(startDate);
    const end   = parseDateOnlyUtc(endDate);
    if (end < start) {
      throw new AppError('Bitiş tarihi başlangıçtan önce olamaz', 400, ErrorCodes.VALIDATION_ERROR);
    }

    // Personel doğrulama
    if (staffId) {
      const staff = await prisma.staff.findFirst({ where: { id: staffId, businessId } });
      if (!staff) throw new AppError('Personel bulunamadı', 404, ErrorCodes.NOT_FOUND);
    }

    const created = await prisma.timeOff.create({
      data: {
        businessId,
        staffId: staffId ?? null,
        startDate: start,
        endDate: end,
        reason: reason ?? null,
      },
      include: {
        staff: { select: { id: true, firstName: true, lastName: true, color: true } },
      },
    });

    sendSuccess(res, created, 201, 'İzin oluşturuldu');
  }),
);

// ─── Sil ─────────────────────────────────────────────────────────────────────
// DELETE /api/businesses/:businessId/time-off/:id
timeOffRouter.delete(
  '/:id',
  authenticate,
  requireRole('BUSINESS_OWNER', 'ADMIN'),
  [param('businessId').isUUID(), param('id').isUUID()],
  validateRequest,
  asyncHandler(async (req, res) => {
    const { businessId, id } = req.params as { businessId: string; id: string };
    await assertBusinessOwnerOrAdmin(businessId, req.user!.userId, req.user!.role);

    const existing = await prisma.timeOff.findFirst({ where: { id, businessId } });
    if (!existing) throw new AppError('İzin bulunamadı', 404, ErrorCodes.NOT_FOUND);

    await prisma.timeOff.delete({ where: { id } });
    sendSuccess(res, { id }, 200, 'İzin silindi');
  }),
);
