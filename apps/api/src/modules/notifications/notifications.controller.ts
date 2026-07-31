import type { Request, Response } from 'express';
import { DevicePlatform } from '@prisma/client';
import { asyncHandler, sendSuccess } from '../../utils/errors.js';
import { notificationsService } from './notifications.service.js';

export class NotificationsController {
  list = asyncHandler(async (req: Request, res: Response) => {
    const result = await notificationsService.getNotifications(
      req.user!.userId,
      req.query.page !== undefined ? Number(req.query.page) : 1,
      req.query.limit !== undefined ? Number(req.query.limit) : 20,
    );
    sendSuccess(res, result);
  });

  unreadCount = asyncHandler(async (req: Request, res: Response) => {
    const result = await notificationsService.getUnreadCount(req.user!.userId);
    sendSuccess(res, result);
  });

  markAsRead = asyncHandler(async (req: Request, res: Response) => {
    const notification = await notificationsService.markAsRead(
      req.params.id,
      req.user!.userId,
    );
    sendSuccess(res, { notification });
  });

  markAllAsRead = asyncHandler(async (req: Request, res: Response) => {
    const result = await notificationsService.markAllAsRead(req.user!.userId);
    sendSuccess(res, result, 200, 'Tüm bildirimler okundu olarak işaretlendi');
  });

  registerDeviceToken = asyncHandler(async (req: Request, res: Response) => {
    const deviceToken = await notificationsService.registerDeviceToken(
      req.user!.userId,
      req.body.token,
      req.body.platform as DevicePlatform,
      req.user!.sessionId,
    );
    sendSuccess(res, { deviceToken }, 201, 'Cihaz token kaydedildi');
  });

  removeDeviceToken = asyncHandler(async (req: Request, res: Response) => {
    const token = decodeURIComponent(req.params.token);
    const result = await notificationsService.removeDeviceToken(req.user!.userId, token);
    sendSuccess(res, result, 200, 'Cihaz token silindi');
  });
}

export const notificationsController = new NotificationsController();
