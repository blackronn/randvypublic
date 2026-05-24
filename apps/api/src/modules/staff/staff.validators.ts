import { body, param } from 'express-validator';

export const businessIdParamValidator = [
  param('businessId').isUUID().withMessage('Geçerli bir işletme ID girin'),
];

export const staffIdParamValidator = [
  param('businessId').isUUID(),
  param('staffId').isUUID(),
];

export const createStaffValidator = [
  param('businessId').isUUID(),
  body('firstName').trim().notEmpty().isLength({ max: 100 }),
  body('lastName').trim().notEmpty().isLength({ max: 100 }),
  body('bio').optional({ values: 'null' }).isString().isLength({ max: 1000 }),
  body('avatarUrl').optional({ values: 'null' }).isURL(),
  body('serviceIds').isArray({ min: 1 }).withMessage('En az bir hizmet seçilmelidir'),
  body('serviceIds.*').isUUID(),
];

export const updateStaffValidator = [
  param('businessId').isUUID(),
  param('staffId').isUUID(),
  body('firstName').optional().trim().notEmpty().isLength({ max: 100 }),
  body('lastName').optional().trim().notEmpty().isLength({ max: 100 }),
  body('bio').optional({ values: 'null' }).isString(),
  body('avatarUrl').optional({ values: 'null' }).isURL(),
  body('serviceIds').optional().isArray({ min: 1 }),
  body('serviceIds.*').optional().isUUID(),
  body('isActive').optional().isBoolean(),
];
