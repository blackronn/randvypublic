import { Router } from 'express';
import { authenticate } from '../auth/auth.middleware.js';
import { businessImagesController } from './business-images.controller.js';

export const businessImagesRouter = Router({ mergeParams: true });

// GET /api/businesses/:businessId/images — herkese açık
businessImagesRouter.get('/', businessImagesController.list);

// POST /api/businesses/:businessId/images — owner only
businessImagesRouter.post('/', authenticate, businessImagesController.add);

// DELETE /api/businesses/:businessId/images/:imageId
businessImagesRouter.delete('/:imageId', authenticate, businessImagesController.remove);

// PATCH /api/businesses/:businessId/images/reorder
businessImagesRouter.patch('/reorder', authenticate, businessImagesController.reorder);
