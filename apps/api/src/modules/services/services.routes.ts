import { Router } from 'express';
import { authenticate, validateRequest } from '../auth/auth.middleware.js';
import { servicesController } from './services.controller.js';
import {
  businessIdParamValidator,
  createServiceValidator,
  serviceIdParamValidator,
  updateServiceValidator,
} from './services.validators.js';

export const servicesRouter = Router({ mergeParams: true });

servicesRouter.get(
  '/',
  businessIdParamValidator,
  validateRequest,
  servicesController.list,
);

servicesRouter.get(
  '/manage',
  authenticate,
  businessIdParamValidator,
  validateRequest,
  servicesController.listManage,
);

servicesRouter.post(
  '/',
  authenticate,
  createServiceValidator,
  validateRequest,
  servicesController.create,
);

servicesRouter.put(
  '/:serviceId',
  authenticate,
  updateServiceValidator,
  validateRequest,
  servicesController.update,
);

servicesRouter.delete(
  '/:serviceId',
  authenticate,
  serviceIdParamValidator,
  validateRequest,
  servicesController.remove,
);
