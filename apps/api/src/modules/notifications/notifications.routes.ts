import { Router } from 'express';
import { authenticate, validateRequest } from '../auth/auth.middleware.js';
import { notificationsController } from './notifications.controller.js';
import {
  deleteDeviceTokenValidator,
  listNotificationsValidator,
  notificationIdValidator,
  registerDeviceTokenValidator,
} from './notifications.validators.js';

export const notificationsRouter = Router();

notificationsRouter.get(
  '/',
  authenticate,
  listNotificationsValidator,
  validateRequest,
  notificationsController.list,
);

notificationsRouter.get(
  '/unread-count',
  authenticate,
  notificationsController.unreadCount,
);

notificationsRouter.put(
  '/read-all',
  authenticate,
  notificationsController.markAllAsRead,
);

notificationsRouter.put(
  '/:id/read',
  authenticate,
  notificationIdValidator,
  validateRequest,
  notificationsController.markAsRead,
);

export const deviceTokensRouter = Router();

deviceTokensRouter.post(
  '/',
  authenticate,
  registerDeviceTokenValidator,
  validateRequest,
  notificationsController.registerDeviceToken,
);

deviceTokensRouter.delete(
  '/:token',
  authenticate,
  deleteDeviceTokenValidator,
  validateRequest,
  notificationsController.removeDeviceToken,
);
