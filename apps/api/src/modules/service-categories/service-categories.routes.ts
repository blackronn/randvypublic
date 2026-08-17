import { Router } from 'express';
import { body, param } from 'express-validator';
import { authenticate, validateRequest } from '../auth/auth.middleware.js';
import { serviceCategoriesController } from './service-categories.controller.js';

export const serviceCategoriesRouter = Router({ mergeParams: true });

// GET /api/businesses/:businessId/service-categories — herkese açık
serviceCategoriesRouter.get('/', param('businessId').isUUID(), validateRequest, serviceCategoriesController.list);

// POST /api/businesses/:businessId/service-categories — owner only
serviceCategoriesRouter.post(
  '/',
  authenticate,
  [
    param('businessId').isUUID(),
    body('name').trim().notEmpty().isLength({ max: 100 }),
    body('icon').optional({ values: 'null' }).isString().isLength({ max: 100 }),
    body('sortOrder').optional().isInt({ min: 0, max: 10_000 }),
    body('sectionId').optional({ values: 'null' }).isUUID(),
  ],
  validateRequest,
  serviceCategoriesController.create,
);

// PATCH /api/businesses/:businessId/service-categories/:categoryId
serviceCategoriesRouter.patch(
  '/:categoryId',
  authenticate,
  [
    param('businessId').isUUID(),
    param('categoryId').isUUID(),
    body('name').optional().trim().notEmpty().isLength({ max: 100 }),
    body('icon').optional({ values: 'null' }).isString().isLength({ max: 100 }),
    body('sortOrder').optional().isInt({ min: 0, max: 10_000 }),
    body('sectionId').optional({ values: 'null' }).isUUID(),
  ],
  validateRequest,
  serviceCategoriesController.update,
);

// DELETE /api/businesses/:businessId/service-categories/:categoryId
serviceCategoriesRouter.delete(
  '/:categoryId',
  authenticate,
  [param('businessId').isUUID(), param('categoryId').isUUID()],
  validateRequest,
  serviceCategoriesController.remove,
);
