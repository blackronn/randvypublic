import { Router } from 'express';
import { body, query } from 'express-validator';
import { authenticate, validateRequest } from '../auth/auth.middleware.js';
import { asyncHandler, sendSuccess } from '../../utils/errors.js';
import {
  createGoogleCalendarAuthUrl,
  disconnectGoogleCalendar,
  getGoogleCalendarStatus,
  handleGoogleCalendarCallback,
} from './google-calendar.service.js';

export const googleCalendarRouter = Router();

googleCalendarRouter.get(
  '/status',
  authenticate,
  query('businessId').isUUID(),
  validateRequest,
  asyncHandler(async (req, res) => {
    const result = await getGoogleCalendarStatus(
      req.user!.userId,
      req.user!.role,
      req.query.businessId as string,
    );
    sendSuccess(res, result);
  }),
);

googleCalendarRouter.post(
  '/auth-url',
  authenticate,
  body('businessId').isUUID(),
  body('returnUrl').trim().isString().isLength({ min: 6, max: 500 }),
  validateRequest,
  asyncHandler(async (req, res) => {
    const result = await createGoogleCalendarAuthUrl({
      userId: req.user!.userId,
      role: req.user!.role,
      businessId: req.body.businessId,
      returnUrl: req.body.returnUrl,
    });
    sendSuccess(res, result);
  }),
);

googleCalendarRouter.get(
  '/callback',
  asyncHandler(async (req, res) => {
    const redirectUrl = await handleGoogleCalendarCallback({
      code: typeof req.query.code === 'string' ? req.query.code : undefined,
      state: typeof req.query.state === 'string' ? req.query.state : undefined,
      error: typeof req.query.error === 'string' ? req.query.error : undefined,
    });
    res.redirect(302, redirectUrl);
  }),
);

googleCalendarRouter.delete(
  '/',
  authenticate,
  body('businessId').isUUID(),
  validateRequest,
  asyncHandler(async (req, res) => {
    const result = await disconnectGoogleCalendar(
      req.user!.userId,
      req.user!.role,
      req.body.businessId,
    );
    sendSuccess(res, result, 200, 'Google Takvim bağlantısı kaldırıldı');
  }),
);
