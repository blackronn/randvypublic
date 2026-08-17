import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { Router } from 'express';
import { body, param } from 'express-validator';
import { authenticate, requireRole, validateRequest } from '../auth/auth.middleware.js';
import { asyncHandler, sendSuccess } from '../../utils/errors.js';
import { couponsService, previewCoupon } from './coupons.service.js';

export const couponsRouter = Router({ mergeParams: true });

/**
 * Token varsa cozer, yoksa misafir olarak devam eder.
 *
 * Randevu akisi girise zorlamiyor; misafir de kupon kodu sorabilmeli. Token
 * varsa kisiye ozel kisitlar ("bu kuponu bir kez kullanabilirsiniz", "yalnizca
 * ilk ziyarette") degerlendirilir, yoksa o kisitlar atlanir ve son soz yine
 * adisyona kalir.
 */
const optionalAuthenticate: RequestHandler = (req: Request, res: Response, next: NextFunction) => {
  void authenticate(req, res, () => {})
    .then(() => next())
    .catch(() => next());
};

const ruleValidators = [
  body('description').optional({ values: 'null' }).isString().isLength({ max: 300 }),
  body('discountType').optional().isIn(['PERCENTAGE', 'FIXED_AMOUNT']),
  // Yuzde ise 1-100, sabit tutar ise KURUS.
  body('discountValue').optional().isInt({ min: 1 }),
  body('maxDiscount').optional({ values: 'null' }).isInt({ min: 1 }),
  body('minSubtotal').optional().isInt({ min: 0 }),
  body('usageLimit').optional({ values: 'null' }).isInt({ min: 1 }),
  body('perCustomerLimit').optional({ values: 'null' }).isInt({ min: 1 }),
  body('startsAt').optional({ values: 'null' }).isISO8601(),
  body('endsAt').optional({ values: 'null' }).isISO8601(),
  body('firstTimeOnly').optional().isBoolean(),
  body('serviceIds').optional().isArray({ max: 200 }),
  body('serviceIds.*').isUUID(),
  body('categoryIds').optional().isArray({ max: 100 }),
  body('categoryIds.*').isUUID(),
];

function parseDates(payload: Record<string, unknown>) {
  return {
    ...payload,
    startsAt: payload.startsAt ? new Date(payload.startsAt as string) : (payload.startsAt as null | undefined),
    endsAt: payload.endsAt ? new Date(payload.endsAt as string) : (payload.endsAt as null | undefined),
  };
}

/**
 * Musteri randevu alirken girdigi kodu sorar. Yazma yok, kilit yok, hak dusmez.
 *
 * Sabit yol; ':couponId' rotalarindan ONCE tanimli olmali.
 */
couponsRouter.post(
  '/preview',
  optionalAuthenticate,
  [
    param('businessId').isUUID(),
    body('code').isString().trim().isLength({ min: 1, max: 40 }),
    body('serviceIds').isArray({ min: 1, max: 5 }),
    body('serviceIds.*').isUUID(),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const payload = req.body as { code: string; serviceIds: string[] };
    const result = await previewCoupon({
      businessId: req.params.businessId as string,
      code: payload.code,
      serviceIds: payload.serviceIds,
      customerId: req.user?.userId ?? null,
    });
    // Gecersiz kupon bir HATA DEGIL: musteri yanlis yazmis olabilir, arayuz
    // sebebi satir ici gostersin diye 200 ile donuyoruz.
    sendSuccess(res, result);
  }),
);

couponsRouter.get(
  '/',
  authenticate,
  requireRole('BUSINESS_OWNER', 'STAFF', 'ADMIN'),
  [param('businessId').isUUID()],
  validateRequest,
  asyncHandler(async (req, res) => {
    const coupons = await couponsService.list(
      req.params.businessId as string,
      req.user!.userId,
      req.user!.role,
    );
    sendSuccess(res, coupons);
  }),
);

couponsRouter.post(
  '/',
  authenticate,
  [
    param('businessId').isUUID(),
    body('code').trim().notEmpty().isLength({ max: 40 }),
    body('discountValue').isInt({ min: 1 }),
    ...ruleValidators,
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const coupon = await couponsService.create(
      req.params.businessId as string,
      req.user!.userId,
      req.user!.role,
      parseDates(req.body as Record<string, unknown>) as never,
    );
    sendSuccess(res, coupon, 201, 'Kupon oluşturuldu');
  }),
);

couponsRouter.patch(
  '/:couponId',
  authenticate,
  [
    param('businessId').isUUID(),
    param('couponId').isUUID(),
    body('code').optional().trim().notEmpty().isLength({ max: 40 }),
    body('isActive').optional().isBoolean(),
    ...ruleValidators,
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const coupon = await couponsService.update(
      req.params.businessId as string,
      req.params.couponId as string,
      req.user!.userId,
      req.user!.role,
      parseDates(req.body as Record<string, unknown>) as never,
    );
    sendSuccess(res, coupon, 200, 'Kupon güncellendi');
  }),
);

couponsRouter.delete(
  '/:couponId',
  authenticate,
  [param('businessId').isUUID(), param('couponId').isUUID()],
  validateRequest,
  asyncHandler(async (req, res) => {
    await couponsService.remove(
      req.params.businessId as string,
      req.params.couponId as string,
      req.user!.userId,
      req.user!.role,
    );
    sendSuccess(res, null, 200, 'Kupon silindi');
  }),
);
