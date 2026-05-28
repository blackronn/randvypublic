import { Router } from 'express';
import { body, param, query } from 'express-validator';
import { authenticate, requireRole, validateRequest } from '../auth/auth.middleware.js';
import { asyncHandler, sendSuccess } from '../../utils/errors.js';
import { subscriptionsService } from './subscriptions.service.js';

export const subscriptionsRouter = Router();

subscriptionsRouter.use(authenticate, requireRole('ADMIN'));

subscriptionsRouter.get(
  '/business/:businessId',
  param('businessId').isUUID(),
  validateRequest,
  asyncHandler(async (req, res) => {
    const sub = await subscriptionsService.getByBusiness(req.params.businessId);
    sendSuccess(res, sub);
  }),
);

subscriptionsRouter.post(
  '/payment-intent',
  [body('amount').isFloat({ min: 1 })],
  validateRequest,
  asyncHandler(async (req, res) => {
    const result = await subscriptionsService.createPaymentIntent(req.body.amount);
    sendSuccess(res, result);
  }),
);

subscriptionsRouter.post(
  '/',
  [
    body('businessId').isUUID(),
    body('plan').isIn(['MONTHLY', 'QUARTERLY', 'BIANNUAL', 'ANNUAL', 'CUSTOM']),
    body('price').isFloat({ min: 0 }),
    body('method').isIn(['CARD', 'CASH']),
    body('customMonths').optional().isInt({ min: 1 }),
    body('stripePaymentIntentId').optional().isString(),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const subscription = await subscriptionsService.create(req.body);
    sendSuccess(res, subscription, 201, 'Abonelik oluşturuldu');
  }),
);

subscriptionsRouter.post(
  '/recurring',
  [
    body('businessId').isUUID(),
    body('priceId').isString().notEmpty(),
    body('months').isInt({ min: 1 }),
    body('stripePaymentMethodId').isString().notEmpty(),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const result = await subscriptionsService.createRecurring(req.body);
    sendSuccess(res, result, 201, 'Tekrarlayan abonelik oluşturuldu');
  }),
);

subscriptionsRouter.get(
  '/expiring',
  query('days').optional().isInt({ min: 1 }),
  validateRequest,
  asyncHandler(async (req, res) => {
    const days = req.query.days ? Number(req.query.days) : 7;
    const subs = await subscriptionsService.getExpiringIn(days);
    sendSuccess(res, subs);
  }),
);
