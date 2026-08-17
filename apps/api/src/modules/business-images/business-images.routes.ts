import { Router } from 'express';
import { body, param } from 'express-validator';
import { authenticate, validateRequest } from '../auth/auth.middleware.js';
import { businessImagesController } from './business-images.controller.js';
import { isAllowedStoredImageUrl } from '../../utils/url-validation.js';

export const businessImagesRouter = Router({ mergeParams: true });

// GET /api/businesses/:businessId/images — herkese açık
businessImagesRouter.get('/', param('businessId').isUUID(), validateRequest, businessImagesController.list);

// POST /api/businesses/:businessId/images — gallery.manage yetkisi gerekir
businessImagesRouter.post(
  '/',
  authenticate,
  [param('businessId').isUUID(), body('url').custom(isAllowedStoredImageUrl)],
  validateRequest,
  businessImagesController.add,
);

// DELETE /api/businesses/:businessId/images/:imageId
businessImagesRouter.delete(
  '/:imageId',
  authenticate,
  [param('businessId').isUUID(), param('imageId').isUUID()],
  validateRequest,
  businessImagesController.remove,
);

// PATCH /api/businesses/:businessId/images/reorder
businessImagesRouter.patch(
  '/reorder',
  authenticate,
  [
    param('businessId').isUUID(),
    body('ids').isArray({ min: 1, max: 6 }),
    body('ids.*').isUUID(),
  ],
  validateRequest,
  businessImagesController.reorder,
);
