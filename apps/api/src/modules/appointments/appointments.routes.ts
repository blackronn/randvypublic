import { Router } from 'express';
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
  requireRole('CUSTOMER'),
  createAppointmentValidator,
  validateRequest,
  appointmentsController.create,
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
