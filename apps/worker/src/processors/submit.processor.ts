import { Worker, type Job as BullJob, type Queue } from 'bullmq';
import type Redis from 'ioredis';
import type { Logger } from 'pino';
import {
  ApiSubmitAdapter,
  BrowserAssistedAdapter,
  ManualSubmitAdapter,
  validatePreSubmissionGuards,
  type ExecutionAdapter,
} from '@job-search/automation';
import {
  buildApprovedSnapshot,
  computeMissingFields,
  createNotificationRecord,
  prisma,
} from '@job-search/database';
import { QUEUE_NAMES, type ExecutionMode } from '@job-search/shared';
import type { NotificationJobPayload } from './notifications.processor';

export interface SubmitJobPayload {
  userId: string;
  applicationId: string;
}

function selectAdapter(mode: ExecutionMode): ExecutionAdapter {
  if (mode === 'API') {
    return new ApiSubmitAdapter();
  }
  if (mode === 'MANUAL') {
    return new ManualSubmitAdapter();
  }
  return new BrowserAssistedAdapter();
}

export async function processSubmitJob(
  payload: SubmitJobPayload,
  logger: Logger,
  adapterOverride?: ExecutionAdapter,
  notificationsQueue?: Queue<NotificationJobPayload>,
): Promise<{ status: string; reason: string }> {
  const application = await prisma.application.findFirst({
    where: {
      id: payload.applicationId,
      userId: payload.userId,
      deletedAt: null,
    },
    include: {
      user: { select: { name: true, email: true } },
      job: {
        include: {
          source: true,
        },
      },
      responses: { orderBy: { questionKey: 'asc' } },
    },
  });

  if (!application) {
    return { status: 'SKIPPED', reason: 'APPLICATION_NOT_FOUND' };
  }

  const automationConfig = await prisma.automationConfig.findUnique({
    where: { userId: payload.userId },
  });

  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const sentToday = await prisma.application.count({
    where: {
      userId: payload.userId,
      status: 'SUBMITTED',
      submittedAt: { gte: startOfDay },
    },
  });
  const maxPerDay = automationConfig?.maxApplicationsPerDay ?? 5;
  if (sentToday >= maxPerDay) {
    return { status: 'SKIPPED', reason: 'DAILY_LIMIT_REACHED' };
  }

  const activeDuplicateCount = await prisma.application.count({
    where: {
      userId: payload.userId,
      jobId: application.jobId,
      id: { not: application.id },
      deletedAt: null,
      status: { notIn: ['CANCELLED', 'REJECTED'] },
    },
  });

  const { contentHash: currentContentHash } = buildApprovedSnapshot({
    applicationId: application.id,
    jobId: application.jobId,
    resumeId: application.resumeId,
    resumeVersion: application.resumeVersion,
    executionMode: application.executionMode,
    coverLetter: application.coverLetter ?? '',
    responses: application.responses.map((r) => ({
      questionKey: r.questionKey,
      questionLabel: r.questionLabel,
      answerText: r.answerText,
      isRequired: r.isRequired,
    })),
    approvedAt: application.approvedAt?.toISOString() ?? '',
  });

  const adapter = adapterOverride ?? selectAdapter(application.executionMode);
  const jobNotExpired =
    application.job.deletedAt === null &&
    application.job.status !== 'EXPIRED' &&
    (!application.job.expiresAt || application.job.expiresAt > new Date());
  const urlAvailable = jobNotExpired
    ? await adapter.checkAvailability(application.job.url)
    : false;

  const missingFields = computeMissingFields(
    application.coverLetter,
    application.responses,
  );

  const guard = validatePreSubmissionGuards({
    status: application.status,
    approvedContentHash: application.approvedContentHash,
    currentContentHash,
    jobAvailable: urlAvailable,
    missingFields,
    hasActiveDuplicate: activeDuplicateCount > 0,
    automationPaused: automationConfig?.isPaused ?? false,
  });

  if (!guard.allowed) {
    await prisma.applicationLog.create({
      data: {
        applicationId: application.id,
        eventType: 'SUBMISSION_BLOCKED',
        previousStatus: application.status,
        newStatus: application.status,
        actor: 'WORKER',
        message: guard.reasons.join(' | '),
      },
    });
    return { status: 'BLOCKED', reason: guard.reasons.join(' | ') };
  }

  // Atomic claim: prevents concurrent workers from double-submitting the same application
  const claimed = await prisma.application.updateMany({
    where: {
      id: application.id,
      userId: payload.userId,
      status: 'APPROVED',
      deletedAt: null,
    },
    data: {
      status: 'PROCESSING',
    },
  });

  if (claimed.count === 0) {
    return { status: 'SKIPPED', reason: 'ALREADY_CLAIMED_OR_MODIFIED' };
  }

  await prisma.applicationLog.create({
    data: {
      applicationId: application.id,
      eventType: 'PROCESSING_STARTED',
      previousStatus: 'APPROVED',
      newStatus: 'PROCESSING',
      actor: 'WORKER',
      message: `Iniciando execução em modo ${application.executionMode}`,
    },
  });

  const result = await adapter.submit({
    applicationId: application.id,
    jobId: application.jobId,
    jobUrl: application.job.url,
    jobTitle: application.job.title,
    company: application.job.company,
    executionMode: application.executionMode,
    approvedContentHash: application.approvedContentHash ?? '',
    coverLetter: application.coverLetter ?? '',
    responses: application.responses.map((r) => ({
      questionKey: r.questionKey,
      questionLabel: r.questionLabel,
      answerText: r.answerText,
    })),
    candidate: {
      name: application.user.name,
      email: application.user.email,
    },
    apiApplyAvailable:
      application.job.source.applyMode === 'API' &&
      application.job.source.integrationMethod === 'OFFICIAL_API',
  });

  const nextStatus = result.outcome;
  await prisma.$transaction(async (tx) => {
    await tx.application.update({
      where: { id: application.id },
      data: {
        status: nextStatus,
        ...(result.outcome === 'SUBMITTED'
          ? {
              submittedAt: new Date(),
              submissionConfirmationRef:
                result.confirmationRef ?? application.idempotencyKey,
              failureReason: null,
            }
          : {}),
        ...(result.outcome === 'FAILED'
          ? { failureReason: result.reason }
          : {}),
      },
    });

    await tx.applicationLog.create({
      data: {
        applicationId: application.id,
        eventType: result.eventType,
        previousStatus: 'PROCESSING',
        newStatus: nextStatus,
        actor: 'WORKER',
        message: result.reason,
        metadataJson: result.metadata ? (result.metadata as object) : undefined,
      },
    });
  });

  logger.info(
    { applicationId: application.id, outcome: nextStatus },
    'Processed application submission',
  );
  try {
    const notifType =
      nextStatus === 'SUBMITTED'
        ? 'APPLICATION_SUBMITTED'
        : nextStatus === 'NEEDS_ACTION'
          ? 'NEEDS_ACTION'
          : 'APPLICATION_FAILED';
    const notif = await createNotificationRecord({
      userId: payload.userId,
      type: notifType,
      title:
        nextStatus === 'SUBMITTED'
          ? `Candidatura enviada: ${application.job.title}`
          : nextStatus === 'NEEDS_ACTION'
            ? `Intervenção necessária: ${application.job.title}`
            : `Falha no envio: ${application.job.title}`,
      body: result.reason,
      entityType: 'APPLICATION',
      entityId: application.id,
    });
    if (notif && notificationsQueue) {
      await notificationsQueue.add(
        'send-notification',
        { notificationId: notif.id, userId: payload.userId },
        { jobId: `notif:${notif.id}`, removeOnComplete: 50, removeOnFail: 50 },
      );
    }
  } catch (err) {
    logger.warn({ err }, 'Failed to emit submission notification');
  }
  return { status: nextStatus, reason: result.reason };
}

export function createSubmitProcessor(
  connection: Redis,
  logger: Logger,
  notificationsQueue?: Queue<NotificationJobPayload>,
): Worker<SubmitJobPayload> {
  return new Worker<SubmitJobPayload>(
    QUEUE_NAMES.APPLICATION_SUBMIT,
    async (job: BullJob<SubmitJobPayload>) => {
      return processSubmitJob(job.data, logger, undefined, notificationsQueue);
    },
    { connection, concurrency: 1 },
  );
}
