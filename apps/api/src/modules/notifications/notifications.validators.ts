import { body, param, query } from 'express-validator';
import { DevicePlatform } from '@prisma/client';

export const listNotificationsValidator = [
  query('page').optional().isInt({ min: 1 }).toInt(),
  query('limit').optional().isInt({ min: 1, max: 100 }).toInt(),
];

export const notificationIdValidator = [param('id').isUUID()];

export const registerDeviceTokenValidator = [
  body('token').trim().notEmpty().isLength({ max: 512 }),
  body('platform').isIn(Object.values(DevicePlatform)),
];

export const deleteDeviceTokenValidator = [
  param('token').trim().notEmpty(),
];
