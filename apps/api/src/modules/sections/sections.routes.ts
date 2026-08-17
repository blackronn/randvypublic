import { Router } from 'express';
import { body, param } from 'express-validator';
import { authenticate, validateRequest } from '../auth/auth.middleware.js';
import { sectionsController } from './sections.controller.js';

export const sectionsRouter = Router({ mergeParams: true });

const nameRule = body('name').trim().notEmpty().isLength({ max: 100 });
const iconRule = body('icon').optional({ values: 'null' }).isString().isLength({ max: 100 });
const colorRule = body('color').optional({ values: 'null' }).isString().isLength({ max: 20 });
const sortRule = body('sortOrder').optional().isInt({ min: 0, max: 10_000 });

// GET /api/businesses/:businessId/sections — public (online randevu sayfasi).
// Yalnizca AKTIF bolumler doner.
sectionsRouter.get(
  '/',
  [param('businessId').isUUID()],
  validateRequest,
  sectionsController.list,
);

// Panel listesi: gizlenmis bolumler de doner. Ayri yol, cunku public GET'te
// `authenticate` yok ve `req.user` hicbir zaman dolmuyor — pasif bolumler
// istense de donmezdi. Projede /services/manage ve /staff/manage ayni desen.
// Sabit yol, '/:sectionId' rotalarindan ONCE tanimlanmali.
sectionsRouter.get(
  '/manage',
  authenticate,
  [param('businessId').isUUID()],
  validateRequest,
  sectionsController.listForPanel,
);

sectionsRouter.post(
  '/',
  authenticate,
  [param('businessId').isUUID(), nameRule, iconRule, colorRule, sortRule],
  validateRequest,
  sectionsController.create,
);

// Katalogdan toplu ekleme. Sabit yol, '/:sectionId'den ONCE.
sectionsRouter.post(
  '/from-presets',
  authenticate,
  [
    param('businessId').isUUID(),
    body('names').isArray({ min: 1, max: 20 }),
    body('names.*').isString().isLength({ max: 100 }),
  ],
  validateRequest,
  sectionsController.createFromPresets,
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
