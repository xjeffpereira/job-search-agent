import { Injectable, NotFoundException } from '@nestjs/common';
import {
  getOrCreateNotificationConfig,
  Prisma,
  prisma,
} from '@job-search/database';
import type {
  ListNotificationsQuery,
  UpdateNotificationConfigInput,
} from '@job-search/shared';

@Injectable()
export class NotificationsService {
  async listNotifications(userId: string, query: ListNotificationsQuery) {
    const where: Prisma.NotificationWhereInput = {
      userId,
      ...(query.unreadOnly ? { readAt: null } : {}),
    };

    const [items, total, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      prisma.notification.count({ where }),
      prisma.notification.count({ where: { userId, readAt: null } }),
    ]);

    return {
      items,
      total,
      unreadCount,
      page: query.page,
      limit: query.limit,
    };
  }

  async markAsRead(userId: string, id: string) {
    const existing = await prisma.notification.findFirst({
      where: { id, userId },
    });
    if (!existing) {
      throw new NotFoundException('Notificação não encontrada');
    }
    if (existing.readAt) {
      return existing;
    }
    return prisma.notification.update({
      where: { id },
      data: { readAt: new Date() },
    });
  }

  async markAllAsRead(userId: string) {
    const result = await prisma.notification.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date() },
    });
    return { updated: result.count };
  }

  async getConfig(userId: string) {
    return getOrCreateNotificationConfig(userId);
  }

  async updateConfig(userId: string, input: UpdateNotificationConfigInput) {
    await getOrCreateNotificationConfig(userId);
    return prisma.notificationConfig.update({
      where: { userId },
      data: {
        ...(input.emailEnabled !== undefined
          ? { emailEnabled: input.emailEnabled }
          : {}),
        ...(input.dashboardEnabled !== undefined
          ? { dashboardEnabled: input.dashboardEnabled }
          : {}),
        ...(input.notifyNewCompatibleJob !== undefined
          ? { notifyNewCompatibleJob: input.notifyNewCompatibleJob }
          : {}),
        ...(input.notifyPendingApproval !== undefined
          ? { notifyPendingApproval: input.notifyPendingApproval }
          : {}),
        ...(input.notifySubmissionResult !== undefined
          ? { notifySubmissionResult: input.notifySubmissionResult }
          : {}),
        ...(input.notifyNeedsAction !== undefined
          ? { notifyNeedsAction: input.notifyNeedsAction }
          : {}),
        ...(input.dailySummaryHour !== undefined
          ? { dailySummaryHour: input.dailySummaryHour }
          : {}),
        ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
      },
    });
  }
}
