import type { Queue } from 'bullmq';
import type { Logger } from 'pino';
import { createNotificationRecord, prisma } from '@job-search/database';
import type { NotificationJobPayload } from '../processors/notifications.processor';

function getHourInTimezone(date: Date, timeZone: string): number {
  const formatter = new Intl.DateTimeFormat('en-US', {
    hour: '2-digit',
    hour12: false,
    timeZone,
  });
  const hourStr = formatter.format(date);
  return Number.parseInt(hourStr, 10) % 24;
}

function getStartOfDayInTimezone(date: Date, timeZone: string): Date {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const pick = (type: Intl.DateTimeFormatPartTypes) =>
    Number.parseInt(parts.find((p) => p.type === type)?.value ?? '0', 10);

  const year = pick('year');
  const month = pick('month');
  const day = pick('day');
  const hour = pick('hour') % 24;
  const minute = pick('minute');
  const second = pick('second');

  const tzWallUtcMs = Date.UTC(year, month - 1, day, hour, minute, second);
  const offsetMs = tzWallUtcMs - Math.floor(date.getTime() / 1000) * 1000;
  return new Date(Date.UTC(year, month - 1, day, 0, 0, 0) - offsetMs);
}

export async function runDailySummaryTick(
  notificationsQueue: Queue<NotificationJobPayload>,
  logger: Logger,
  now = new Date(),
): Promise<number> {
  const configs = await prisma.notificationConfig.findMany({
    select: {
      userId: true,
      dailySummaryHour: true,
      timezone: true,
    },
  });

  let dispatched = 0;

  for (const config of configs) {
    let effectiveTz = config.timezone || 'America/Sao_Paulo';
    let currentHour = 0;
    try {
      currentHour = getHourInTimezone(now, effectiveTz);
    } catch {
      effectiveTz = 'America/Sao_Paulo';
      currentHour = getHourInTimezone(now, effectiveTz);
    }

    if (currentHour !== config.dailySummaryHour) {
      continue;
    }

    const startOfDay = getStartOfDayInTimezone(now, effectiveTz);

    const alreadySentToday = await prisma.notification.count({
      where: {
        userId: config.userId,
        type: 'DAILY_SUMMARY',
        createdAt: { gte: startOfDay },
      },
    });
    if (alreadySentToday > 0) {
      continue;
    }

    const [jobsFound, compatibleCount, pendingApproval, submitted, failed, needsAction] =
      await Promise.all([
        prisma.job.count({
          where: { userId: config.userId, createdAt: { gte: startOfDay }, deletedAt: null },
        }),
        prisma.jobAnalysis.count({
          where: {
            job: { userId: config.userId, deletedAt: null },
            score: { gte: 75 },
            createdAt: { gte: startOfDay },
          },
        }),
        prisma.application.count({
          where: { userId: config.userId, status: 'PENDING_REVIEW', deletedAt: null },
        }),
        prisma.application.count({
          where: { userId: config.userId, status: 'SUBMITTED', submittedAt: { gte: startOfDay } },
        }),
        prisma.application.count({
          where: { userId: config.userId, status: 'FAILED', updatedAt: { gte: startOfDay } },
        }),
        prisma.application.count({
          where: { userId: config.userId, status: 'NEEDS_ACTION', deletedAt: null },
        }),
      ]);

    const body = `Resumo diário: ${jobsFound} vagas encontradas hoje (${compatibleCount} compatíveis >= 75%), ${pendingApproval} aguardando aprovação, ${submitted} enviadas hoje, ${needsAction} aguardando ação manual, ${failed} falhas.`;

    const record = await createNotificationRecord({
      userId: config.userId,
      type: 'DAILY_SUMMARY',
      title: 'Resumo diário de candidaturas',
      body,
    });

    if (record) {
      await notificationsQueue.add(
        'send-notification',
        { notificationId: record.id, userId: config.userId },
        { jobId: `notif:${record.id}`, removeOnComplete: 50, removeOnFail: 50 },
      );
      dispatched += 1;
    }
  }

  if (dispatched > 0) {
    logger.info({ dispatched }, 'Daily summary notifications dispatched');
  }
  return dispatched;
}

export function startDailySummaryScheduler(
  notificationsQueue: Queue<NotificationJobPayload>,
  logger: Logger,
): () => void {
  let running = false;
  const interval = setInterval(() => {
    if (running) return;
    running = true;
    void runDailySummaryTick(notificationsQueue, logger)
      .catch((err) => {
        logger.error({ err }, 'Daily summary scheduler tick failed');
      })
      .finally(() => {
        running = false;
      });
  }, 60_000);

  return () => clearInterval(interval);
}
