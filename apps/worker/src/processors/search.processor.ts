import { Queue, Worker } from 'bullmq';
import type Redis from 'ioredis';
import type { Logger } from 'pino';
import { ingestNormalizedJobsForUser, prisma } from '@job-search/database';
import {
  CareerSitesAdapter,
  type CareerSitesConfig,
  type NormalizedJobPayload,
} from '@job-search/integrations';
import {
  QUEUE_NAMES,
  searchJobPayloadSchema,
  type SearchJobPayload,
} from '@job-search/shared';

export interface AnalysisQueueDispatcher {
  enqueueAnalysis(payload: { jobId: string; userId: string }): Promise<void>;
}

export async function processSearchJob(
  payload: SearchJobPayload,
  logger: Logger,
  analysisDispatcher?: AnalysisQueueDispatcher,
  fetchImpl: typeof fetch = fetch,
): Promise<{ createdJobIds: string[]; duplicateCount: number; errors: string[] }> {
  const automation = await prisma.automationConfig.findUnique({
    where: { userId: payload.userId },
    select: { isPaused: true },
  });
  if (automation?.isPaused) {
    logger.info({ userId: payload.userId }, 'Skipping search job: global automation paused (RN015)');
    return { createdJobIds: [], duplicateCount: 0, errors: [] };
  }

  const config = await prisma.searchConfig.findFirst({
    where: { id: payload.searchConfigId, userId: payload.userId },
  });
  if (!config || !config.isActive) {
    logger.info({ searchConfigId: payload.searchConfigId }, 'Skipping inactive search config');
    return { createdJobIds: [], duplicateCount: 0, errors: [] };
  }

  const sources = await prisma.jobSource.findMany({
    where: {
      userId: payload.userId,
      isEnabled: true,
      searchAvailable: true,
      ...(payload.sourceIds && payload.sourceIds.length > 0
        ? { id: { in: payload.sourceIds } }
        : {}),
    },
  });

  const createdJobIds: string[] = [];
  let duplicateCount = 0;
  const allErrors: string[] = [];

  for (const source of sources) {
    try {
      let fetched: NormalizedJobPayload[] = [];
      let sourceErrors: string[] = [];

      if (source.provider === 'CAREER_SITE') {
        const cfg = (source.configJson ?? {}) as CareerSitesConfig;
        const adapter = new CareerSitesAdapter(cfg, fetchImpl);
        const res = await adapter.fetchJobs({
          roles: config.roles,
          keywords: config.keywords,
          excludedKeywords: config.excludedKeywords,
          location: config.location ?? undefined,
        });
        fetched = res.jobs;
        sourceErrors = res.errors;
      }

      const ingested = await ingestNormalizedJobsForUser(
        payload.userId,
        source.id,
        fetched,
      );
      createdJobIds.push(...ingested.createdJobIds);
      duplicateCount += ingested.duplicateCount;

      if (analysisDispatcher) {
        for (const jobId of ingested.nonDuplicateJobIds) {
          await analysisDispatcher.enqueueAnalysis({
            jobId,
            userId: payload.userId,
          });
        }
      }

      await prisma.jobSource.update({
        where: { id: source.id },
        data: {
          lastSyncAt: new Date(),
          lastSyncStatus:
            sourceErrors.length > 0
              ? `PARTIAL: ${sourceErrors.join('; ').slice(0, 200)}`
              : `OK (${fetched.length} found)`,
        },
      });
      allErrors.push(...sourceErrors);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown source error';
      allErrors.push(`${source.provider}: ${message}`);
      await prisma.jobSource.update({
        where: { id: source.id },
        data: {
          lastSyncAt: new Date(),
          lastSyncStatus: `ERROR: ${message.slice(0, 200)}`,
        },
      });
    }
  }

  return { createdJobIds, duplicateCount, errors: allErrors };
}

export function createSearchProcessor(
  connection: Redis,
  analysisQueue: Queue,
  logger: Logger,
): Worker {
  const dispatcher: AnalysisQueueDispatcher = {
    enqueueAnalysis: async ({ jobId, userId }) => {
      await analysisQueue.add(
        'analyze-job',
        { jobId, userId, requestedAt: new Date().toISOString() },
        {
          jobId: `analyze-${jobId}`,
          attempts: 3,
          backoff: { type: 'exponential', delay: 15_000 },
          removeOnComplete: 100,
          removeOnFail: 100,
        },
      );
    },
  };

  const worker = new Worker(
    QUEUE_NAMES.JOB_SEARCH,
    async (job) => {
      const parsed = searchJobPayloadSchema.parse(job.data);
      return processSearchJob(parsed, logger, dispatcher);
    },
    {
      connection,
      concurrency: 1,
    },
  );

  worker.on('ready', () => {
    logger.info({ queue: QUEUE_NAMES.JOB_SEARCH }, 'BullMQ search worker ready');
  });

  worker.on('error', (err) => {
    logger.error({ err }, 'BullMQ search worker error');
  });

  return worker;
}
