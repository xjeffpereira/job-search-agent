import type { Queue } from 'bullmq';
import pino from 'pino';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '@job-search/database';
import type { NotificationJobPayload } from '../processors/notifications.processor';
import { runDailySummaryTick } from './daily-summary.scheduler';

describe('DailySummaryScheduler', () => {
  const logger = pino({ enabled: false });

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('dispatches daily summary when hour matches timezone and none sent today', async () => {
    vi.spyOn(prisma.notificationConfig, 'findMany').mockResolvedValueOnce([
      {
        userId: 'user-1',
        dailySummaryHour: 18,
        timezone: 'America/Sao_Paulo',
      },
    ] as never);
    vi.spyOn(prisma.notification, 'count').mockResolvedValueOnce(0);
    vi.spyOn(prisma.job, 'count').mockResolvedValueOnce(4);
    vi.spyOn(prisma.jobAnalysis, 'count').mockResolvedValueOnce(2);
    vi.spyOn(prisma.application, 'count')
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(0)
      .mockResolvedValueOnce(0);
    vi.spyOn(prisma.notificationConfig, 'findUnique').mockResolvedValueOnce({
      userId: 'user-1',
      emailEnabled: true,
      dashboardEnabled: true,
      notifyNewCompatibleJob: true,
      notifyPendingApproval: true,
      notifySubmissionResult: true,
      notifyNeedsAction: true,
    } as never);
    vi.spyOn(prisma.notification, 'create').mockResolvedValueOnce({
      id: 'notif-daily-1',
    } as never);

    const queue = {
      add: vi.fn().mockResolvedValue({ id: 'notif:notif-daily-1' }),
    } as unknown as Queue<NotificationJobPayload>;

    // 21:00 UTC === 18:00 America/Sao_Paulo
    const now = new Date('2026-12-14T21:00:00.000Z');
    const count = await runDailySummaryTick(queue, logger, now);

    expect(count).toBe(1);
    expect(queue.add).toHaveBeenCalledTimes(1);
  });
});
