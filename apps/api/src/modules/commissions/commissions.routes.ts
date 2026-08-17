import { Router } from 'express';
import { body, param, query } from 'express-validator';
import { authenticate, requireRole, validateRequest } from '../auth/auth.middleware.js';
import { asyncHandler, sendSuccess } from '../../utils/errors.js';
import { getIstanbulDateRange } from '../../utils/time.js';
import { commissionsService } from './commissions.service.js';

export const commissionsRouter = Router({ mergeParams: true });

const datePattern = /^\d{4}-\d{2}-\d{2}$/;

// Prim oranlari varsayilan olarak personelden gizli; gorme ve yonetme ayri
// yetkiler olarak isletme sahibi tarafindan verilebilir.
commissionsRouter.get(
  '/rules',
  authenticate,
  requireRole('BUSINESS_OWNER', 'STAFF', 'ADMIN'),
  [param('businessId').isUUID()],
  validateRequest,
  asyncHandler(async (req, res) => {
    const rules = await commissionsService.listRules(
      req.params.businessId as string, req.user!.userId, req.user!.role,
    );
    sendSuccess(res, rules);
  }),
);

commissionsRouter.post(
  '/rules',
  authenticate,
  requireRole('BUSINESS_OWNER', 'STAFF', 'ADMIN'),
  [
    param('businessId').isUUID(),
    body('staffId').optional({ values: 'null' }).isUUID(),
    body('serviceId').optional({ values: 'null' }).isUUID(),
    body('basis').optional().isIn(['SERVICE', 'PRODUCT', 'PACKAGE']),
    body('basisAmount').optional().isIn(['LINE_NET', 'GROSS_PROFIT']),
    body('rateType').optional().isIn(['PERCENTAGE', 'FIXED_AMOUNT']),
    body('rateValue').isInt({ min: 1 }),
    body('thresholdAmount').optional({ values: 'null' }).isInt({ min: 0 }),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const rule = await commissionsService.createRule(
      req.params.businessId as string, req.user!.userId, req.user!.role, req.body,
    );
    sendSuccess(res, rule, 201, 'Prim kuralı eklendi');
  }),
);

commissionsRouter.patch(
  '/rules/:ruleId',
  authenticate,
  requireRole('BUSINESS_OWNER', 'STAFF', 'ADMIN'),
  [
    param('businessId').isUUID(),
    param('ruleId').isUUID(),
    body('rateValue').optional().isInt({ min: 1 }),
    body('basisAmount').optional().isIn(['LINE_NET', 'GROSS_PROFIT']),
    body('rateType').optional().isIn(['PERCENTAGE', 'FIXED_AMOUNT']),
    body('thresholdAmount').optional({ values: 'null' }).isInt({ min: 0 }),
    body('isActive').optional().isBoolean(),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const rule = await commissionsService.updateRule(
      req.params.businessId as string, req.params.ruleId as string,
      req.user!.userId, req.user!.role, req.body,
    );
    sendSuccess(res, rule, 200, 'Prim kuralı güncellendi');
  }),
);

commissionsRouter.delete(
  '/rules/:ruleId',
  authenticate,
  requireRole('BUSINESS_OWNER', 'STAFF', 'ADMIN'),
  [param('businessId').isUUID(), param('ruleId').isUUID()],
  validateRequest,
  asyncHandler(async (req, res) => {
    await commissionsService.removeRule(
      req.params.businessId as string, req.params.ruleId as string,
      req.user!.userId, req.user!.role,
    );
    sendSuccess(res, null, 200, 'Prim kuralı silindi');
  }),
);

/**
 * Ozet. Personel de cagirabilir ama YALNIZCA kendi primini gorur; servis
 * katmani istenen staffId'yi yok sayip kendi kaydina daraltir.
 */
commissionsRouter.get(
  '/summary',
  authenticate,
  requireRole('BUSINESS_OWNER', 'STAFF', 'ADMIN'),
  [
    param('businessId').isUUID(),
    query('from').matches(datePattern),
    query('to').matches(datePattern),
    query('staffId').optional().isUUID(),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const summary = await commissionsService.summary(
      req.params.businessId as string,
      req.user!.userId,
      req.user!.role,
      getIstanbulDateRange(req.query.from as string).start,
      getIstanbulDateRange(req.query.to as string).end,
      req.query.staffId as string | undefined,
    );
    sendSuccess(res, summary);
  }),
);

commissionsRouter.post(
  '/payouts',
  authenticate,
  requireRole('BUSINESS_OWNER', 'STAFF', 'ADMIN'),
  [
    param('businessId').isUUID(),
    body('staffId').isUUID(),
    // Tutar KURUS.
    body('amount').isInt({ min: 1 }),
    body('periodFrom').matches(datePattern),
    body('periodTo').matches(datePattern),
    body('note').optional({ values: 'null' }).isString().isLength({ max: 300 }),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const payload = req.body as {
      staffId: string; amount: number; periodFrom: string; periodTo: string; note?: string | null;
    };
    const payout = await commissionsService.payout(
      req.params.businessId as string, req.user!.userId, req.user!.role,
      {
        staffId: payload.staffId,
        amount: payload.amount,
        periodFrom: getIstanbulDateRange(payload.periodFrom).start,
        periodTo: getIstanbulDateRange(payload.periodTo).end,
        note: payload.note,
      },
    );
    sendSuccess(res, payout, 201, 'Prim ödemesi kaydedildi');
  }),
);
