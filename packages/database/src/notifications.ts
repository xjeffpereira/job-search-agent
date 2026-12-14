import type { Notification, NotificationConfig } from '@prisma/client';
import type { NotificationEventType } from '@job-search/shared';
import { prisma } from './index';

export interface CreateNotificationInput {
  userId: string;
  type: NotificationEventType;
  title: string;
  body: string;
  entityType?: string;
  entityId?: string;
}

export async function getOrCreateNotificationConfig(
  userId: string,
): Promise<NotificationConfig> {
  const existing = await prisma.notificationConfig.findUnique({
    where: { userId },
  });
  if (existing) {
    return existing;
  }
  return prisma.notificationConfig.create({
    data: { userId },
  });
}

function isEventEnabled(
  config: Awaited<ReturnType<typeof getOrCreateNotificationConfig>>,
  type: NotificationEventType,
): boolean {
  switch (type) {
    case 'NEW_COMPATIBLE_JOB':
      return config.notifyNewCompatibleJob;
    case 'PENDING_APPROVAL':
    case 'APPLICATION_APPROVED':
      return config.notifyPendingApproval;
    case 'APPLICATION_SUBMITTED':
    case 'APPLICATION_FAILED':
      return config.notifySubmissionResult;
    case 'NEEDS_ACTION':
    case 'INTEGRATION_ERROR':
      return config.notifyNeedsAction;
    case 'DAILY_SUMMARY':
      return true;
    default:
      return true;
  }
}

export async function createNotificationRecord(
  input: CreateNotificationInput,
): Promise<Notification | null> {
  const config = await getOrCreateNotificationConfig(input.userId);
  if (!isEventEnabled(config, input.type)) {
    return null;
  }
  if (!config.dashboardEnabled && !config.emailEnabled) {
    return null;
  }

  return prisma.notification.create({
    data: {
      userId: input.userId,
      type: input.type,
      title: input.title,
      body: input.body,
      entityType: input.entityType ?? null,
      entityId: input.entityId ?? null,
      emailStatus: config.emailEnabled ? 'PENDING' : 'SKIPPED',
    },
  });
}
