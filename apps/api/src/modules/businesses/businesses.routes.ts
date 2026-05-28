import { Router } from 'express';
import { authenticate, requireRole, validateRequest } from '../auth/auth.middleware.js';
import {
  businessCalendarValidator,
  createManualAppointmentValidator,
} from '../appointments/appointments.validators.js';
import { appointmentsController } from '../appointments/appointments.controller.js';
import { listBusinessReviewsValidator } from '../reviews/reviews.validators.js';
import { reviewsController } from '../reviews/reviews.controller.js';
import { servicesRouter } from '../services/services.routes.js';
import { staffRouter } from '../staff/staff.routes.js';
import { serviceCategoriesRouter } from '../service-categories/service-categories.routes.js';
import { businessImagesRouter } from '../business-images/business-images.routes.js';
import { businessesController } from './businesses.controller.js';
import {
  availabilityValidator,
  createBusinessValidator,
  listBusinessesValidator,
  slugParamValidator,
  updateBusinessValidator,
  updateHoursValidator,
} from './businesses.validators.js';

export const businessesRouter = Router();

businessesRouter.get(
  '/',
  listBusinessesValidator,
  validateRequest,
  businessesController.list,
);

businessesRouter.post(
  '/',
  authenticate,
  requireRole('BUSINESS_OWNER'),
  createBusinessValidator,
  validateRequest,
  businessesController.create,
);

businessesRouter.get(
  '/:id/availability',
  availabilityValidator,
  validateRequest,
  businessesController.getAvailability,
);

businessesRouter.get(
  '/:id/stats',
  authenticate,
  businessesController.getStats,
);

businessesRouter.get(
  '/:id/customers',
  authenticate,
  businessesController.getCustomers,
);

businessesRouter.get(
  '/:id/reports',
  authenticate,
  businessesController.getReports,
);

businessesRouter.put(
  '/:id/hours',
  authenticate,
  updateHoursValidator,
  validateRequest,
  businessesController.updateHours,
);

businessesRouter.put(
  '/:id',
  authenticate,
  updateBusinessValidator,
  validateRequest,
  businessesController.update,
);

businessesRouter.get(
  '/:id/hours',
  authenticate,
  businessesController.getHours,
);

businessesRouter.get(
  '/:businessId/appointments',
  authenticate,
  businessCalendarValidator,
  validateRequest,
  appointmentsController.listBusinessCalendar,
);

businessesRouter.post(
  '/:businessId/appointments/manual',
  authenticate,
  requireRole('BUSINESS_OWNER', 'STAFF'),
  createManualAppointmentValidator,
  validateRequest,
  appointmentsController.createManual,
);

businessesRouter.get(
  '/:businessId/reviews',
  listBusinessReviewsValidator,
  validateRequest,
  reviewsController.listByBusiness,
);

businessesRouter.use('/:businessId/services', servicesRouter);
businessesRouter.use('/:businessId/staff', staffRouter);
businessesRouter.use('/:businessId/service-categories', serviceCategoriesRouter);
businessesRouter.use('/:businessId/images', businessImagesRouter);

businessesRouter.get(
  '/:slug',
  slugParamValidator,
  validateRequest,
  businessesController.getBySlug,
);
