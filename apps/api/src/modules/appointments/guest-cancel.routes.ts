import { Router } from 'express';
import { body, param } from 'express-validator';
import { validateRequest } from '../auth/auth.middleware.js';
import { asyncHandler, sendSuccess } from '../../utils/errors.js';
import { appointmentCancelLinkRateLimiter } from '../../middleware/security-rate-limit.js';
import { guestCancelService } from './guest-cancel.service.js';

/**
 * /api/appointments/cancel-link/:token — misafir iptal baglantisi uclari.
 *
 * authenticate YOK: kimlik imzali token'dir (utils/appointment-cancel-token).
 * appointmentsRouter icinde `/:id/cancel`'dan ONCE baglanir ki
 * `cancel-link` yolu `:id` ile eslesmesin.
 */
export const guestCancelRouter = Router();

// Alt sinir YOK: kisa/bozuk token da 400 degil, servisteki generic 404'e
// dusmeli (sozlesme: her gecersiz token ayni 404; web 400'u "tekrar dene"
// hatasi olarak gosterir). Ust sinir yalnizca jwt.verify'a dev girdi vermemek icin.
const tokenParam = param('token').isString().isLength({ max: 1024 });

guestCancelRouter.get(
  '/:token',
  appointmentCancelLinkRateLimiter,
  [tokenParam],
  validateRequest,
  asyncHandler(async (req, res) => {
    const state = await guestCancelService.getState(String(req.params.token));
    sendSuccess(res, state);
  }),
);

guestCancelRouter.post(
  '/:token',
  appointmentCancelLinkRateLimiter,
  [
    tokenParam,
    body('reason').optional({ values: 'falsy' }).isString().trim().isLength({ max: 300 }),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const state = await guestCancelService.cancel(
      String(req.params.token),
      typeof req.body?.reason === 'string' ? req.body.reason : undefined,
    );
    sendSuccess(res, state, 200, 'Randevu iptal edildi');
  }),
);
