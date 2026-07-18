import { Router } from 'express';
import { body } from 'express-validator';
import { authenticate, requireRole, validateRequest } from '../auth/auth.middleware.js';
import { appointmentsController } from './appointments.controller.js';
import {
  appointmentIdParamValidator,
  cancelAppointmentValidator,
  createAppointmentValidator,
  listMyAppointmentsValidator,
} from './appointments.validators.js';

export const appointmentsRouter = Router();

appointmentsRouter.post(
  '/',
  authenticate,
  requireRole('CUSTOMER', 'BUSINESS_OWNER', 'STAFF'),
  createAppointmentValidator,
  validateRequest,
  appointmentsController.create,
);

// Misafir (üyeliği olmayan) randevu — auth gerekmez
appointmentsRouter.post(
  '/guest/request-otp',
  [
    body('businessId').isUUID(),
    body('staffId').isUUID(),
    body('serviceId').isUUID(),
    body('startTime').isISO8601(),
    body('firstName').trim().notEmpty().isLength({ max: 100 }),
    body('lastName').optional({ values: 'falsy' }).isString().isLength({ max: 100 }),
    body('phone').trim().notEmpty().isString(),
    body('email').optional({ values: 'falsy' }).isEmail(),
    body('notes').optional({ values: 'falsy' }).isString().isLength({ max: 500 }),
  ],
  validateRequest,
  appointmentsController.requestGuestOtp,
);

appointmentsRouter.post(
  '/guest/confirm',
  [
    body('verificationId').isUUID(),
    body('token').trim().isLength({ min: 6, max: 6 }).isNumeric(),
  ],
  validateRequest,
  appointmentsController.confirmGuestOtp,
);

appointmentsRouter.post(
  '/guest',
  [
    body('businessId').isUUID(),
    body('staffId').isUUID(),
    body('serviceId').isUUID(),
    body('startTime').isISO8601(),
    body('firstName').trim().notEmpty().isLength({ max: 100 }),
    body('lastName').optional({ values: 'falsy' }).isString().isLength({ max: 100 }),
    body('phone').trim().notEmpty().isString(),
    body('email').optional({ values: 'falsy' }).isEmail(),
    body('notes').optional({ values: 'falsy' }).isString().isLength({ max: 500 }),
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
