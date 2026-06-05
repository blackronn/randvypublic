import { Router } from 'express';
import { body, param, query } from 'express-validator';
import { authenticate, requireRole, validateRequest } from '../auth/auth.middleware.js';
import { adminController } from './admin.controller.js';
import { asyncHandler, sendSuccess } from '../../utils/errors.js';
import { subscriptionsService } from '../subscriptions/subscriptions.service.js';

export const adminRouter = Router();

adminRouter.use(authenticate, requireRole('ADMIN'));

adminRouter.get('/dashboard', adminController.getDashboard);

adminRouter.get(
  '/businesses',
  [
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('search').optional().isString(),
    query('status').optional().isIn(['pending', 'verified', 'inactive']),
    query('categoryId').optional().isUUID(),
    query('city').optional().isString(),
  ],
  validateRequest,
  adminController.listBusinesses,
);

adminRouter.get('/businesses/:id', param('id').isUUID(), validateRequest, adminController.getBusiness);

adminRouter.patch(
  '/businesses/:id',
  [
    param('id').isUUID(),
    body('isVerified').optional().isBoolean(),
    body('isActive').optional().isBoolean(),
  ],
  validateRequest,
  adminController.updateBusiness,
);

adminRouter.get(
  '/users',
  [
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('search').optional().isString(),
    query('role').optional().isIn(['CUSTOMER', 'BUSINESS_OWNER', 'STAFF', 'ADMIN']),
  ],
  validateRequest,
  adminController.listUsers,
);

adminRouter.patch(
  '/users/:id',
  [param('id').isUUID(), body('isActive').optional().isBoolean()],
  validateRequest,
  adminController.updateUser,
);

adminRouter.post(
  '/users/:id/reset-password',
  param('id').isUUID(),
  validateRequest,
  adminController.sendPasswordReset,
);

adminRouter.get(
  '/appointments',
  [
    query('page').optional().isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 100 }),
    query('status').optional().isString(),
    query('businessId').optional().isUUID(),
    query('from').optional().isISO8601(),
    query('to').optional().isISO8601(),
  ],
  validateRequest,
  adminController.listAppointments,
);

adminRouter.post(
  '/businesses',
  [
    body('ownerFirstName').trim().notEmpty(),
    body('ownerLastName').trim().notEmpty(),
    body('ownerEmail').isEmail().normalizeEmail(),
    body('ownerPhone').optional({ values: 'falsy' }).isString(),
    body('name').trim().notEmpty().isLength({ max: 200 }),
    body('description').optional({ values: 'falsy' }).isString().isLength({ max: 2000 }),
    body('categoryId').isUUID(),
    body('phone').trim().notEmpty(),
    body('email').optional({ values: 'falsy' }).isEmail(),
    body('website').optional({ values: 'falsy' }).isURL(),
    body('googlePlaceId').optional({ values: 'falsy' }).isString(),
    body('address.street').trim().notEmpty(),
    body('address.city').trim().notEmpty(),
    body('address.district').optional({ values: 'falsy' }).isString(),
    body('address.latitude').isFloat({ min: -90, max: 90 }),
    body('address.longitude').isFloat({ min: -180, max: 180 }),
    body('address.postalCode').optional({ values: 'falsy' }).isString(),
  ],
  validateRequest,
  adminController.createBusiness,
);

adminRouter.get('/categories', adminController.listCategories);

adminRouter.post(
  '/categories',
  [
    body('name').trim().notEmpty(),
    body('slug').trim().notEmpty(),
    body('iconUrl').optional().isString(),
    body('parentId').optional().isUUID(),
    body('sortOrder').optional().isInt(),
  ],
  validateRequest,
  adminController.createCategory,
);

adminRouter.put(
  '/categories/:id',
  [
    param('id').isUUID(),
    body('name').optional().trim().notEmpty(),
    body('slug').optional().trim().notEmpty(),
    body('iconUrl').optional().isString(),
    body('isActive').optional().isBoolean(),
    body('sortOrder').optional().isInt(),
  ],
  validateRequest,
  adminController.updateCategory,
);

adminRouter.delete(
  '/categories/:id',
  param('id').isUUID(),
  validateRequest,
  adminController.deleteCategory,
);

// ─── Abonelik plan fiyatları (admin düzenler) ─────────────────────────────────
adminRouter.get(
  '/subscription-plans',
  asyncHandler(async (_req, res) => {
    const plans = await subscriptionsService.getAllPlanConfigs();
    sendSuccess(res, plans);
  }),
);

adminRouter.put(
  '/subscription-plans/:key',
  [
    param('key').isIn(['MONTHLY', 'QUARTERLY', 'BIANNUAL', 'ANNUAL']),
    body('amountKurus').optional().isInt({ min: 0 }).withMessage('Fiyat (kuruş) 0 veya üzeri tam sayı olmalı'),
    body('label').optional().trim().notEmpty(),
    body('isActive').optional().isBoolean(),
  ],
  validateRequest,
  asyncHandler(async (req, res) => {
    const updated = await subscriptionsService.updatePlanConfig(req.params.key as string, {
      amountKurus: req.body.amountKurus,
      label: req.body.label,
      isActive: req.body.isActive,
    });
    sendSuccess(res, updated, 200, 'Plan güncellendi');
  }),
);
