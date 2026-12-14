import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { config as loadEnv } from 'dotenv';
import { Queue } from 'bullmq';
import Redis from 'ioredis';
import pino from 'pino';
import { checkDatabaseConnection, prisma } from '@job-search/database';
import { QUEUE_NAMES, type SearchJobPayload } from '@job-search/shared';
import { createAnalysisProcessor } from './processors/analysis.processor';
import {
  createNotificationsProcessor,
  type NotificationJobPayload,
} from './processors/notifications.processor';
import { createPrepareProcessor } from './processors/prepare.processor';
import { createSearchProcessor } from './processors/search.processor';
import { createSubmitProcessor } from './processors/submit.processor';
import { startDailySummaryScheduler } from './schedulers/daily-summary.scheduler';
import { startHeartbeatScheduler } from './schedulers/heartbeat.scheduler';
import { startImapAlertsScheduler } from './schedulers/imap-alerts.scheduler';
import { startSearchScheduler } from './schedulers/search.scheduler';

const rootEnvPath = resolve(__dirname, '../../../.env');
if (existsSync(rootEnvPath)) {
  loadEnv({ path: rootEnvPath });
}

const logger = pino({
  name: 'job-search-worker',
  level: process.env.LOG_LEVEL ?? 'info',
  redact: {
    paths: [
      '*.password',
      '*.passwordHash',
      '*.token',
      '*.apiKey',
      '*.secret',
      '*.imapPass',
      '*.pass',
      '*.extractedRawText',
      '*.authorization',
      '*.cookie',
      'req.headers.authorization',
      'req.headers.cookie',
    ],
    censor: '[REDACTED]',
  },
});

async function bootstrap(): Promise<void> {
  const dbOk = await checkDatabaseConnection();
  if (!dbOk) {
    throw new Error('PostgreSQL connection check failed');
  }

  const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379';
  const redis = new Redis(redisUrl, {
    maxRetriesPerRequest: null,
  });

  // BullMQ Workers use blocking Redis commands and must not share the heartbeat/producer connection.
  const bullSearchConnection = redis.duplicate({
    maxRetriesPerRequest: null,
  });
  const bullAnalysisConnection = redis.duplicate({
    maxRetriesPerRequest: null,
  });
  const bullPrepareConnection = redis.duplicate({
    maxRetriesPerRequest: null,
  });
  const bullSubmitConnection = redis.duplicate({
    maxRetriesPerRequest: null,
  });
  const bullNotificationsConnection = redis.duplicate({
    maxRetriesPerRequest: null,
  });

  const pong = await redis.ping();
  if (pong !== 'PONG') {
    throw new Error(`Unexpected Redis PING response: ${pong}`);
  }

  const searchQueue = new Queue<SearchJobPayload>(QUEUE_NAMES.JOB_SEARCH, {
    connection: redis,
  });
  const analysisQueue = new Queue(QUEUE_NAMES.JOB_ANALYSIS, {
    connection: redis,
  });
  const prepareQueue = new Queue(QUEUE_NAMES.APPLICATION_PREPARE, {
    connection: redis,
  });
  const notificationsQueue = new Queue<NotificationJobPayload>(
    QUEUE_NAMES.NOTIFICATIONS,
    { connection: redis },
  );

  const searchWorker = createSearchProcessor(
    bullSearchConnection,
    analysisQueue,
    logger,
  );
  const analysisWorker = createAnalysisProcessor(
    bullAnalysisConnection,
    prepareQueue,
    logger,
    notificationsQueue,
  );
  const prepareWorker = createPrepareProcessor(
    bullPrepareConnection,
    logger,
    notificationsQueue,
  );
  const submitWorker = createSubmitProcessor(
    bullSubmitConnection,
    logger,
    notificationsQueue,
  );
  const notificationsWorker = createNotificationsProcessor(
    bullNotificationsConnection,
    logger,
  );
  const stopHeartbeat = startHeartbeatScheduler(redis, logger);
  const stopSearchScheduler = startSearchScheduler(searchQueue, logger);
  const stopDailySummaryScheduler = startDailySummaryScheduler(
    notificationsQueue,
    logger,
  );
  const stopImapAlertsScheduler = startImapAlertsScheduler(
    analysisQueue,
    logger,
  );

  logger.info('Job Search Worker started (PostgreSQL + Redis connected)');

  const shutdown = async (signal: string) => {
    logger.info({ signal }, 'Shutting down worker');
    stopSearchScheduler();
    stopDailySummaryScheduler();
    stopImapAlertsScheduler();
    await stopHeartbeat();
    await searchWorker.close();
    await analysisWorker.close();
    await prepareWorker.close();
    await submitWorker.close();
    await notificationsWorker.close();
    await searchQueue.close().catch(() => undefined);
    await analysisQueue.close().catch(() => undefined);
    await prepareQueue.close().catch(() => undefined);
    await notificationsQueue.close().catch(() => undefined);
    await bullSearchConnection.quit().catch(() => undefined);
    await bullAnalysisConnection.quit().catch(() => undefined);
    await bullPrepareConnection.quit().catch(() => undefined);
    await bullSubmitConnection.quit().catch(() => undefined);
    await bullNotificationsConnection.quit().catch(() => undefined);
    await redis.quit().catch(() => undefined);
    await prisma.$disconnect();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

bootstrap().catch((error) => {
  logger.error({ err: error }, 'Failed to start Job Search Worker');
  process.exit(1);
});
