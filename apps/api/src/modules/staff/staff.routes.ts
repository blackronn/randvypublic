import { Router } from 'express';
import { authenticate, validateRequest } from '../auth/auth.middleware.js';
import { staffController } from './staff.controller.js';
import {
  businessIdParamValidator,
  createStaffValidator,
  staffIdParamValidator,
  updateStaffValidator,
} from './staff.validators.js';

export const staffRouter = Router({ mergeParams: true });

staffRouter.get(
  '/',
  businessIdParamValidator,
  validateRequest,
  staffController.list,
);

staffRouter.get(
  '/manage',
  authenticate,
  businessIdParamValidator,
  validateRequest,
  staffController.listManage,
);

staffRouter.post(
  '/',
  authenticate,
  createStaffValidator,
  validateRequest,
  staffController.create,
);

staffRouter.put(
  '/:staffId',
  authenticate,
  updateStaffValidator,
  validateRequest,
  staffController.update,
);

staffRouter.delete(
  '/:staffId',
  authenticate,
  staffIdParamValidator,
  validateRequest,
  staffController.remove,
);
