import { Worker, type Job as BullJob } from 'bullmq';
import type Redis from 'ioredis';
import type { Logger } from 'pino';
import { prisma } from '@job-search/database';
import { QUEUE_NAMES } from '@job-search/shared';
import { renderNotificationEmail } from '../templates/notification-email';

export interface NotificationJobPayload {
  notificationId: string;
  userId: string;
}

export type EmailSender = (params: {
  to: string;
  from: string;
  subject: string;
  text: string;
  html: string;
}) => Promise<void>;

async function sendViaResend(params: {
  to: string;
  from: string;
  subject: string;
  text: string;
  html: string;
}): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    throw new Error('RESEND_API_KEY not configured');
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${apiKey}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        from: params.from,
        to: [params.to],
        subject: params.subject,
        text: params.text,
        html: params.html,
      }),
      signal: controller.signal,
    });
    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      throw new Error(`Resend HTTP ${response.status}: ${errorText.slice(0, 200)}`);
    }
  } finally {
    clearTimeout(timer);
  }
}

export async function processNotificationJob(
  payload: NotificationJobPayload,
  logger: Logger,
  senderOverride?: EmailSender,
): Promise<{ emailStatus: 'SENT' | 'SKIPPED' | 'FAILED' }> {
  const notification = await prisma.notification.findFirst({
    where: { id: payload.notificationId, userId: payload.userId },
    include: {
      user: { select: { email: true, name: true } },
    },
  });
  if (!notification) {
    return { emailStatus: 'SKIPPED' };
  }

  const config = await prisma.notificationConfig.findUnique({
    where: { userId: payload.userId },
  });
  const emailEnabled =
    (process.env.NOTIFICATION_EMAIL_ENABLED ?? 'true') !== 'false' &&
    (config?.emailEnabled ?? true);

  if (!emailEnabled || (!senderOverride && !process.env.RESEND_API_KEY)) {
    await prisma.notification.update({
      where: { id: notification.id },
      data: {
        emailStatus: 'SKIPPED',
        emailError: !emailEnabled
          ? 'E-mail desabilitado nas preferências'
          : 'RESEND_API_KEY não configurada',
      },
    });
    return { emailStatus: 'SKIPPED' };
  }

  const from = process.env.EMAIL_FROM || 'Job Search Agent <noreply@localhost>';
  const rendered = renderNotificationEmail({
    recipientName: notification.user.name,
    type: notification.type,
    title: notification.title,
    body: notification.body,
  });

  try {
    const sender = senderOverride ?? sendViaResend;
    await sender({
      to: notification.user.email,
      from,
      subject: rendered.subject,
      text: rendered.text,
      html: rendered.html,
    });

    await prisma.notification.update({
      where: { id: notification.id },
      data: {
        emailStatus: 'SENT',
        emailError: null,
      },
    });
    return { emailStatus: 'SENT' };
  } catch (error) {
    const message =
      error instanceof Error ? error.message.slice(0, 500) : 'Email delivery failed';
    // Never throw: email failure must not block job/application processing
    await prisma.notification.update({
      where: { id: notification.id },
      data: {
        emailStatus: 'FAILED',
        emailError: message,
      },
    });
    logger.warn(
      { notificationId: notification.id, err: message },
      'Email delivery failed (non-blocking)',
    );
    return { emailStatus: 'FAILED' };
  }
}

export function createNotificationsProcessor(
  connection: Redis,
  logger: Logger,
): Worker<NotificationJobPayload> {
  return new Worker<NotificationJobPayload>(
    QUEUE_NAMES.NOTIFICATIONS,
    async (job: BullJob<NotificationJobPayload>) => {
      return processNotificationJob(job.data, logger);
    },
    { connection, concurrency: 3 },
  );
}
