import { Router } from 'express';
import { body, param, query } from 'express-validator';
import { authenticate, validateRequest } from '../auth/auth.middleware.js';
import { sectionsController } from './sections.controller.js';

export const sectionsRouter = Router({ mergeParams: true });

const nameRule = body('name').trim().notEmpty().isLength({ max: 100 });
const iconRule = body('icon').optional({ values: 'null' }).isString().isLength({ max: 100 });
const colorRule = body('color').optional({ values: 'null' }).isString().isLength({ max: 20 });
const sortRule = body('sortOrder').optional().isInt({ min: 0, max: 10_000 });

// GET /api/businesses/:businessId/sections — public (online randevu sayfasi da kullanir)
sectionsRouter.get(
  '/',
  [param('businessId').isUUID(), query('includeInactive').optional().isBoolean()],
  validateRequest,
  sectionsController.list,
);

sectionsRouter.post(
  '/',
  authenticate,
  [param('businessId').isUUID(), nameRule, iconRule, colorRule, sortRule],
  validateRequest,
  sectionsController.create,
);

// Sabit yol, '/:sectionId' rotalarindan ONCE tanimlanmali.
sectionsRouter.patch(
  '/reorder',
  authenticate,
  [
    param('businessId').isUUID(),
    body('sectionIds').isArray({ min: 1, max: 20 }),
    body('sectionIds.*').isUUID(),
  ],
  validateRequest,
  sectionsController.reorder,
);

sectionsRouter.patch(
  '/:sectionId',
  authenticate,
  [
    param('businessId').isUUID(),
    param('sectionId').isUUID(),
    body('name').optional().trim().notEmpty().isLength({ max: 100 }),
    iconRule,
    colorRule,
    sortRule,
    body('isActive').optional().isBoolean(),
  ],
  validateRequest,
  sectionsController.update,
);

// Yumusak silme: bolum gizlenir, icerigin bagi korunur.
sectionsRouter.delete(
  '/:sectionId',
  authenticate,
  [param('businessId').isUUID(), param('sectionId').isUUID()],
  validateRequest,
  sectionsController.hide,
);

// Kalici silme. Gecmis randevusu olan bolum 409 doner.
sectionsRouter.delete(
  '/:sectionId/permanent',
  authenticate,
  [param('businessId').isUUID(), param('sectionId').isUUID()],
  validateRequest,
  sectionsController.remove,
);
