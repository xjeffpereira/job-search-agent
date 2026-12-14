import { Queue, Worker } from 'bullmq';
import type Redis from 'ioredis';
import type { Logger } from 'pino';
import { z } from 'zod';
import {
  GeminiJobAnalyzer,
  passesDeterministicPreFilter,
} from '@job-search/ai';
import { createNotificationRecord, Prisma, prisma } from '@job-search/database';
import { QUEUE_NAMES } from '@job-search/shared';
import type { NotificationJobPayload } from './notifications.processor';

const analysisPayloadSchema = z.object({
  jobId: z.string().uuid(),
  userId: z.string().uuid(),
  requestedAt: z.string().optional(),
});

export interface PrepareQueueDispatcher {
  enqueuePrepare(payload: { jobId: string; userId: string }): Promise<void>;
}

export interface AnalysisRateLimitConfig {
  max: number;
  duration: number;
}

export function resolveAnalysisRateLimit(
  env: NodeJS.ProcessEnv = process.env,
): AnalysisRateLimitConfig {
  const parsedMax = Number.parseInt(env.JOB_ANALYSIS_RATE_LIMIT_MAX ?? '', 10);
  const parsedDuration = Number.parseInt(
    env.JOB_ANALYSIS_RATE_LIMIT_DURATION_MS ?? '',
    10,
  );
  return {
    max: Number.isInteger(parsedMax) && parsedMax >= 1 ? parsedMax : 10,
    duration:
      Number.isInteger(parsedDuration) && parsedDuration >= 1000
        ? parsedDuration
        : 60_000,
  };
}

export async function processAnalysisJob(
  rawPayload: unknown,
  logger: Logger,
  analyzerOverride?: GeminiJobAnalyzer,
  prepareDispatcher?: PrepareQueueDispatcher,
  notificationsQueue?: Queue<NotificationJobPayload>,
): Promise<{ status: 'ANALYZED' | 'SKIPPED' | 'PRE_FILTERED_OUT'; score?: number }> {
  const payload = analysisPayloadSchema.parse(rawPayload);

  if (!analyzerOverride && !process.env.GEMINI_API_KEY) {
    logger.warn({ jobId: payload.jobId }, 'Skipping job analysis: GEMINI_API_KEY not configured');
    return { status: 'SKIPPED' };
  }

  const job = await prisma.job.findFirst({
    where: { id: payload.jobId, userId: payload.userId, deletedAt: null },
  });
  if (!job || job.status === 'EXPIRED') {
    return { status: 'SKIPPED' };
  }

  const resume = await prisma.resume.findFirst({
    where: { userId: payload.userId, isActive: true, deletedAt: null },
    orderBy: { version: 'desc' },
  });
  if (!resume) {
    logger.info({ userId: payload.userId }, 'Skipping analysis: no active resume');
    return { status: 'SKIPPED' };
  }

  const profile = await prisma.professionalProfile.findUnique({
    where: { userId: payload.userId },
    include: {
      experiences: true,
      skills: true,
      education: true,
      certifications: true,
    },
  });
  if (!profile) {
    return { status: 'SKIPPED' };
  }

  const searchConfig = await prisma.searchConfig.findFirst({
    where: { userId: payload.userId, isActive: true },
    orderBy: { updatedAt: 'desc' },
  });

  if (searchConfig) {
    const preFilter = passesDeterministicPreFilter(job, {
      excludedKeywords: searchConfig.excludedKeywords,
      modalities: searchConfig.modalities,
    });
    if (!preFilter.passed) {
      await prisma.job.update({
        where: { id: job.id },
        data: { status: 'DISCARDED' },
      });
      return { status: 'PRE_FILTERED_OUT' };
    }
  }

  const analyzer = analyzerOverride ?? new GeminiJobAnalyzer();
  const result = await analyzer.analyzeJob({
    profile,
    job,
    resumeVersion: resume.version,
  });

  await prisma.$transaction(async (tx) => {
    await tx.jobAnalysis.upsert({
      where: {
        jobId_resumeId_promptVersion: {
          jobId: job.id,
          resumeId: resume.id,
          promptVersion: result.promptVersion,
        },
      },
      update: {
        resumeVersion: resume.version,
        model: result.model,
        tokensUsed: result.tokensUsed,
        score: result.output.score,
        scoreBreakdownJson: result.output.appliedWeights as unknown as Prisma.InputJsonValue,
        classification: result.output.classification,
        strengths: result.output.strengths,
        gaps: result.output.gaps,
        missingMandatoryRequirements: result.output.missingMandatoryRequirements,
        mandatoryRequirementsMet: result.output.mandatoryRequirementsMet,
        recommendation: result.output.recommendation,
        explanation: result.output.explanation,
        rawValidatedJson: result.output as unknown as Prisma.InputJsonValue,
      },
      create: {
        jobId: job.id,
        resumeId: resume.id,
        resumeVersion: resume.version,
        model: result.model,
        promptVersion: result.promptVersion,
        tokensUsed: result.tokensUsed,
        score: result.output.score,
        scoreBreakdownJson: result.output.appliedWeights as unknown as Prisma.InputJsonValue,
        classification: result.output.classification,
        strengths: result.output.strengths,
        gaps: result.output.gaps,
        missingMandatoryRequirements: result.output.missingMandatoryRequirements,
        mandatoryRequirementsMet: result.output.mandatoryRequirementsMet,
        recommendation: result.output.recommendation,
        explanation: result.output.explanation,
        rawValidatedJson: result.output as unknown as Prisma.InputJsonValue,
      },
    });

    await tx.job.update({
      where: { id: job.id },
      data: { status: 'ANALYZED' },
    });
  });

  const minScore = searchConfig?.minCompatibilityScore ?? 75;
  if (result.output.score >= minScore && result.output.mandatoryRequirementsMet) {
    try {
      const notif = await createNotificationRecord({
        userId: payload.userId,
        type: 'NEW_COMPATIBLE_JOB',
        title: `Nova vaga compatível (${result.output.score}%): ${job.title}`,
        body: `${job.title} em ${job.company} atingiu ${result.output.score}% de aderência.`,
        entityType: 'JOB',
        entityId: job.id,
      });
      if (notif && notificationsQueue) {
        await notificationsQueue.add(
          'send-notification',
          { notificationId: notif.id, userId: payload.userId },
          { jobId: `notif:${notif.id}`, removeOnComplete: 50, removeOnFail: 50 },
        );
      }
    } catch (err) {
      logger.warn({ err }, 'Failed to emit NEW_COMPATIBLE_JOB notification');
    }

    if (prepareDispatcher) {
      await prepareDispatcher.enqueuePrepare({
        jobId: job.id,
        userId: payload.userId,
      });
    }
  }

  return { status: 'ANALYZED', score: result.output.score };
}

export function createAnalysisProcessor(
  connection: Redis,
  prepareQueue: Queue,
  logger: Logger,
  notificationsQueue?: Queue<NotificationJobPayload>,
): Worker {
  const limiter = resolveAnalysisRateLimit();
  const dispatcher: PrepareQueueDispatcher = {
    enqueuePrepare: async ({ jobId, userId }) => {
      await prepareQueue.add(
        'prepare-application',
        { jobId, userId, requestedAt: new Date().toISOString() },
        { jobId: `prepare-${jobId}`, removeOnComplete: 100, removeOnFail: 100 },
      );
    },
  };

  const worker = new Worker(
    QUEUE_NAMES.JOB_ANALYSIS,
    async (job) =>
      processAnalysisJob(job.data, logger, undefined, dispatcher, notificationsQueue),
    {
      connection,
      concurrency: 1,
      limiter,
    },
  );

  worker.on('ready', () => {
    logger.info(
      { queue: QUEUE_NAMES.JOB_ANALYSIS, limiter },
      'BullMQ analysis worker ready',
    );
  });

  worker.on('error', (err) => {
    logger.error({ err }, 'BullMQ analysis worker error');
  });

  return worker;
}
