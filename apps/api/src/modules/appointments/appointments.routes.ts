import { Router } from 'express';
import { body } from 'express-validator';
import { authenticate, validateRequest } from '../auth/auth.middleware.js';
import { appointmentsController } from './appointments.controller.js';
import { guestCancelRouter } from './guest-cancel.routes.js';
import {
  appointmentIdParamValidator,
  cancelAppointmentValidator,
  createAppointmentValidator,
  listMyAppointmentsValidator,
  rescheduleAppointmentValidator,
} from './appointments.validators.js';
import {
  guestBookingRateLimiter,
  guestOtpConfirmRateLimiter,
  guestOtpEmailRateLimiter,
  guestOtpIpRateLimiter,
  guestOtpPhoneRateLimiter,
} from '../../middleware/security-rate-limit.js';

export const appointmentsRouter = Router();

// Misafir iptal baglantisi — oturumsuz; `/:id/...` yollarindan ONCE baglanir
// ki "cancel-link" bir randevu id'si gibi yakalanmasin.
appointmentsRouter.use('/cancel-link', guestCancelRouter);

appointmentsRouter.post(
  '/',
  authenticate,
  createAppointmentValidator,
  validateRequest,
  appointmentsController.create,
);

// Misafir (üyeliği olmayan) randevu — auth gerekmez
appointmentsRouter.post(
  '/guest/request-otp',
  guestOtpIpRateLimiter,
  guestOtpPhoneRateLimiter,
  [
    body('businessId').isUUID(),
    body('staffId').isUUID(),
    body('serviceId').isUUID(),
    body('serviceIds').optional().isArray({ min: 1, max: 5 }),
    body('serviceIds.*').optional().isUUID(),
    body('startTime').isISO8601(),
    body('firstName').trim().notEmpty().isLength({ max: 100 }),
    body('lastName').optional({ values: 'falsy' }).isString().isLength({ max: 100 }),
    body('phone').trim().notEmpty().isString(),
    body('email').optional({ values: 'falsy' }).isEmail(),
    body('notes').optional({ values: 'falsy' }).isString().isLength({ max: 500 }),
    // Kupon kodu misafir akisinda da girilebilir; kasaya tasinir.
    body('couponCode').optional({ values: 'falsy' }).isString().trim().isLength({ max: 40 }),
    body('verificationToken').optional({ values: 'falsy' }).isString().isLength({ max: 2048 }),
  ],
  validateRequest,
  appointmentsController.requestGuestOtp,
);

appointmentsRouter.post(
  '/guest/resend-email-otp',
  guestOtpEmailRateLimiter,
  [
    body('verificationId').isUUID(),
    body('email').trim().isEmail().normalizeEmail(),
  ],
  validateRequest,
  appointmentsController.resendGuestEmailOtp,
);

appointmentsRouter.post(
  '/guest/confirm',
  guestOtpConfirmRateLimiter,
  [
    body('verificationId').isUUID(),
    body('token').trim().isLength({ min: 6, max: 6 }).isNumeric(),
  ],
  validateRequest,
  appointmentsController.confirmGuestOtp,
);

appointmentsRouter.post(
  '/guest',
  guestBookingRateLimiter,
  [
    body('businessId').isUUID(),
    body('staffId').isUUID(),
    body('serviceId').isUUID(),
    body('serviceIds').optional().isArray({ min: 1, max: 5 }),
    body('serviceIds.*').optional().isUUID(),
    body('startTime').isISO8601(),
    body('firstName').trim().notEmpty().isLength({ max: 100 }),
    body('lastName').optional({ values: 'falsy' }).isString().isLength({ max: 100 }),
    body('phone').trim().notEmpty().isString(),
    body('email').optional({ values: 'falsy' }).isEmail(),
    body('notes').optional({ values: 'falsy' }).isString().isLength({ max: 500 }),
    // Kupon kodu misafir akisinda da girilebilir; kasaya tasinir.
    body('couponCode').optional({ values: 'falsy' }).isString().trim().isLength({ max: 40 }),
    body('verificationToken').isString().isLength({ min: 20, max: 2048 }),
  ],
  validateRequest,
  appointmentsController.createGuest,
);

appointmentsRouter.get(
  '/my',
  authenticate,
  listMyAppointmentsValidator,
  validateRequest,
  appointmentsController.listMine,
);

appointmentsRouter.get(
  '/:id',
  authenticate,
  appointmentIdParamValidator,
  validateRequest,
  appointmentsController.getById,
);

appointmentsRouter.put(
  '/:id/confirm',
  authenticate,
  appointmentIdParamValidator,
  validateRequest,
  appointmentsController.confirm,
);

appointmentsRouter.put(
  '/:id/cancel',
  authenticate,
  cancelAppointmentValidator,
  validateRequest,
  appointmentsController.cancel,
);

appointmentsRouter.put(
  '/:id/reschedule',
  authenticate,
  rescheduleAppointmentValidator,
  validateRequest,
  appointmentsController.reschedule,
);

appointmentsRouter.put(
  '/:id/complete',
  authenticate,
  appointmentIdParamValidator,
  validateRequest,
  appointmentsController.complete,
);

appointmentsRouter.put(
  '/:id/no-show',
  authenticate,
  appointmentIdParamValidator,
  validateRequest,
  appointmentsController.markNoShow,
);
