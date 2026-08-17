import { Router } from 'express';
import { param, query } from 'express-validator';
import { prisma } from '@appointly/database';
import { authenticate, requireRole, validateRequest } from '../auth/auth.middleware.js';
import { asyncHandler, sendSuccess } from '../../utils/errors.js';
import { assertBusinessMember } from '../../lib/business-access.js';
import {
  STAFF_PERMISSIONS,
  assertPermission,
  resolveViewerScope,
} from '../../lib/staff-permissions.js';
import { getIstanbulDateRange } from '../../utils/time.js';

export const feedbackRouter = Router({ mergeParams: true });

const datePattern = /^\d{4}-\d{2}-\d{2}$/;

/**
 * GET /api/businesses/:businessId/feedback
 *
 * Isletmeye birakilan yorumlar. Sayfali: yuksek veri miktarinda ekran
 * tamamini cekmesin diye limit/offset kullanilir.
 *
 * Veri izolasyonu: sorgu daima oturumdan dogrulanan businessId ile sinirli;
 * baska isletmenin yorumu hicbir kosulda donmez.
 */
feedbackRouter.get(
  '/',
  authenticate,
  requireRole('BUSINESS_OWNER', 'STAFF'),
  [
    param('businessId').isUUID(),
    query('from').optional().matches(datePattern),
    query('to').optional().matches(datePattern),
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('offset').optional().isInt({ min: 0 }),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const businessId = req.params.businessId as string;
    await assertBusinessMember(businessId, req.user!.userId, req.user!.role);
    // Panelin yorum ekrani. Musteri adi kirpilmis olsa da puan ve yorum metni
    // isletme ici bilgidir; reviews.view olmadan gorunmez.
    const scope = await resolveViewerScope(businessId, req.user!.userId, req.user!.role);
    assertPermission(scope, STAFF_PERMISSIONS.REVIEWS_VIEW);

    const limit = req.query.limit ? Number(req.query.limit) : 20;
    const offset = req.query.offset ? Number(req.query.offset) : 0;

    const from = req.query.from as string | undefined;
    const to = req.query.to as string | undefined;
    const dateFilter = {
      ...(from && { gte: getIstanbulDateRange(from).start }),
      ...(to && { lte: getIstanbulDateRange(to).end }),
    };

    const where = {
      businessId,
      isVisible: true,
      ...(from || to ? { createdAt: dateFilter } : {}),
    };

    const [total, reviews, aggregate] = await Promise.all([
      prisma.review.count({ where }),
      prisma.review.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: offset,
        take: limit,
        select: {
          id: true,
          rating: true,
          comment: true,
          createdAt: true,
          ownerReply: true,
          ownerRepliedAt: true,
          customer: { select: { firstName: true, lastName: true } },
          appointment: {
            select: {
              startTime: true,
              staff: { select: { firstName: true, lastName: true } },
              service: { select: { name: true } },
              services: {
                orderBy: { sortOrder: 'asc' },
                select: { service: { select: { name: true } } },
              },
            },
          },
        },
      }),
      prisma.review.aggregate({ where, _avg: { rating: true } }),
    ]);

    const items = reviews.map((review) => {
      const services = review.appointment?.services ?? [];
      const serviceName = services.length > 0
        ? services.map((item) => item.service?.name).filter(Boolean).join(' + ')
        : review.appointment?.service?.name ?? null;

      return {
        id: review.id,
        rating: review.rating,
        comment: review.comment,
        createdAt: review.createdAt,
        ownerReply: review.ownerReply,
        ownerRepliedAt: review.ownerRepliedAt,
        // Soyadi tam yazilmaz: panelde musteri gizliligi korunur.
        customerName: review.customer
          ? `${review.customer.firstName} ${review.customer.lastName?.[0] ?? ''}${review.customer.lastName ? '.' : ''}`.trim()
          : 'Anonim',
        staffName: review.appointment?.staff
          ? `${review.appointment.staff.firstName} ${review.appointment.staff.lastName}`.trim()
          : null,
        serviceName,
        appointmentAt: review.appointment?.startTime ?? null,
      };
    });

    sendSuccess(res, {
      items,
      total,
      limit,
      offset,
      hasMore: offset + items.length < total,
      averageRating: aggregate._avg.rating ? Number(aggregate._avg.rating.toFixed(2)) : null,
    });
  }),
);
