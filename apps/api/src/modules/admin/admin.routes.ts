import { Router } from 'express';
import { body, param, query } from 'express-validator';
import { authenticate, requireRole, validateRequest } from '../auth/auth.middleware.js';
import { adminController } from './admin.controller.js';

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
