import { Worker } from 'bullmq';
import type Redis from 'ioredis';
import type { Logger } from 'pino';
import { QUEUE_NAMES } from '../jobs/queues';

export function createBootstrapProcessor(
  connection: Redis,
  logger: Logger,
): Worker {
  const worker = new Worker(
    QUEUE_NAMES.JOB_SEARCH,
    async (job) => {
      logger.info({ jobId: job.id, name: job.name }, 'Received bootstrap job');
      return { acknowledged: true };
    },
    {
      connection,
      concurrency: 1,
    },
  );

  worker.on('ready', () => {
    logger.info({ queue: QUEUE_NAMES.JOB_SEARCH }, 'BullMQ bootstrap worker ready');
  });

  worker.on('error', (err) => {
    logger.error({ err }, 'BullMQ worker error');
  });

  return worker;
}
