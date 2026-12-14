import type { Queue } from 'bullmq';
import type { Logger } from 'pino';
import { prisma } from '@job-search/database';
import type { SearchJobPayload } from '@job-search/shared';

const POLL_INTERVAL_MS = 60_000;

export function startSearchScheduler(
  searchQueue: Queue<SearchJobPayload>,
  logger: Logger,
): () => void {
  const tick = async () => {
    const now = new Date();
    const dueConfigs = await prisma.searchConfig.findMany({
      where: {
        isActive: true,
        isPaused: false,
        OR: [{ nextRunAt: null }, { nextRunAt: { lte: now } }],
      },
      include: {
        user: {
          select: {
            deletedAt: true,
            automationConfig: { select: { isPaused: true } },
          },
        },
      },
    });

    for (const cfg of dueConfigs) {
      if (cfg.user.deletedAt || cfg.user.automationConfig?.isPaused) {
        continue;
      }

      const nextRunAt = new Date(
        now.getTime() + cfg.intervalMinutes * 60 * 1000,
      );

      await searchQueue.add(
        'search:scheduled',
        {
          searchConfigId: cfg.id,
          userId: cfg.userId,
          trigger: 'SCHEDULED',
          requestedAt: now.toISOString(),
        },
        {
          jobId: `scheduled-${cfg.id}-${Math.floor(now.getTime() / 60_000)}`,
          removeOnComplete: 50,
          removeOnFail: 100,
        },
      );

      await prisma.searchConfig.update({
        where: { id: cfg.id },
        data: { lastRunAt: now, nextRunAt },
      });
    }
  };

  let running = false;
  const timer = setInterval(() => {
    if (running) {
      return;
    }
    running = true;
    void tick()
      .catch((err) => {
        logger.error({ err }, 'Search scheduler tick failed');
      })
      .finally(() => {
        running = false;
      });
  }, POLL_INTERVAL_MS);

  return () => {
    clearInterval(timer);
  };
}
