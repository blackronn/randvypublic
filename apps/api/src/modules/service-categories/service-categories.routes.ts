import { Router } from 'express';
import { authenticate } from '../auth/auth.middleware.js';
import { serviceCategoriesController } from './service-categories.controller.js';

export const serviceCategoriesRouter = Router({ mergeParams: true });

// GET /api/businesses/:businessId/service-categories — herkese açık
serviceCategoriesRouter.get('/', serviceCategoriesController.list);

// POST /api/businesses/:businessId/service-categories — owner only
serviceCategoriesRouter.post('/', authenticate, serviceCategoriesController.create);

// PATCH /api/businesses/:businessId/service-categories/:categoryId
serviceCategoriesRouter.patch('/:categoryId', authenticate, serviceCategoriesController.update);

// DELETE /api/businesses/:businessId/service-categories/:categoryId
serviceCategoriesRouter.delete('/:categoryId', authenticate, serviceCategoriesController.remove);
