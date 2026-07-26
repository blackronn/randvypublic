import { prisma } from '@appointly/database';
import type { DevicePlatform, NotificationType, Prisma } from '@prisma/client';
import { sendPushNotification } from '../../utils/push.service.js';
import { AppError, ErrorCodes } from '../../utils/errors.js';

export interface CreateNotificationInput {
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  data?: Prisma.InputJsonValue;
  /** false ise yalnızca DB kaydı (varsayılan: true) */
  sendPush?: boolean;
}

export class NotificationsService {
  async createNotification(input: CreateNotificationInput) {
    const notification = await prisma.notification.create({
      data: {
        userId: input.userId,
        type: input.type,
        title: input.title,
        body: input.body,
        data: input.data,
      },
    });

    if (input.sendPush !== false) {
      const dataRecord: Record<string, string> =
        input.data && typeof input.data === 'object' && !Array.isArray(input.data)
          ? Object.fromEntries(
              Object.entries(input.data as Record<string, unknown>).map(([k, v]) => [
                k,
                String(v),
              ]),
            )
          : {};
      dataRecord.notificationId = notification.id;

      void sendPushNotification(input.userId, input.title, input.body, dataRecord);
    }

    return notification;
  }

  /** Ana iş akışını bloklamadan bildirim oluşturur. */
  dispatchAsync(input: CreateNotificationInput): void {
    setImmediate(() => {
      void this.createNotification(input).catch((err) => {
        console.error('[notifications] dispatchAsync hatası:', err);
      });
    });
  }

  async getNotifications(userId: string, page = 1, limit = 20) {
    const skip = (page - 1) * limit;

    const [items, total] = await Promise.all([
      prisma.notification.findMany({
        where: { userId },
        orderBy: [{ isRead: 'asc' }, { createdAt: 'desc' }],
        skip,
        take: limit,
      }),
      prisma.notification.count({ where: { userId } }),
    ]);

    return {
      items,
      total,
      page,
      limit,
      hasNext: skip + limit < total,
    };
  }

  async getUnreadCount(userId: string) {
    const count = await prisma.notification.count({
      where: { userId, isRead: false },
    });
    return { count };
  }

  async markAsRead(notificationId: string, userId: string) {
    const notification = await prisma.notification.findFirst({
      where: { id: notificationId, userId },
    });

    if (!notification) {
      throw new AppError('Bildirim bulunamadı', 404, ErrorCodes.NOT_FOUND);
    }

    if (notification.isRead) {
      return notification;
    }

    return prisma.notification.update({
      where: { id: notificationId },
      data: { isRead: true, readAt: new Date() },
    });
  }

  async markAllAsRead(userId: string) {
    const result = await prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true, readAt: new Date() },
    });
    return { updated: result.count };
  }

  async registerDeviceToken(userId: string, token: string, platform: DevicePlatform) {
    return prisma.$transaction(async (tx) => {
      // Aynı fiziksel cihaz başka bir hesaba geçtiyse eski hesabın pushlarını kes.
      await tx.deviceToken.updateMany({
        where: { token, userId: { not: userId }, isActive: true },
        data: { isActive: false },
      });

      return tx.deviceToken.upsert({
        where: { userId_token: { userId, token } },
        update: { platform, isActive: true },
        create: { userId, token, platform },
      });
    });
  }

  async removeDeviceToken(userId: string, token: string) {
    const existing = await prisma.deviceToken.findUnique({
      where: { userId_token: { userId, token } },
    });

    if (!existing) {
      throw new AppError('Cihaz token\'ı bulunamadı', 404, ErrorCodes.NOT_FOUND);
    }

    await prisma.deviceToken.update({
      where: { userId_token: { userId, token } },
      data: { isActive: false },
    });

    return { removed: true };
  }
}

export const notificationsService = new NotificationsService();

/** @deprecated notificationsService.dispatchAsync kullanın */
export const notificationService = {
  sendAsync: (input: CreateNotificationInput) => notificationsService.dispatchAsync(input),
};
