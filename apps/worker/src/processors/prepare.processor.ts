import { Worker, type Job as BullJob, type Queue } from 'bullmq';
import type Redis from 'ioredis';
import type { Logger } from 'pino';
import { GeminiApplicationWriter } from '@job-search/ai';
import {
  createNotificationRecord,
  createPreparedApplicationTx,
  Prisma,
  prisma,
} from '@job-search/database';
import { QUEUE_NAMES } from '@job-search/shared';
import type { NotificationJobPayload } from './notifications.processor';

export interface PrepareJobPayload {
  userId: string;
  jobId: string;
  resumeId?: string;
}

export async function processPrepareJob(
  payload: PrepareJobPayload,
  logger: Logger,
  writerOverride?: GeminiApplicationWriter | null,
  notificationsQueue?: Queue<NotificationJobPayload>,
): Promise<{ status: 'PREPARED' | 'SKIPPED'; applicationId?: string; reason?: string }> {
  const existing = await prisma.application.findFirst({
    where: {
      userId: payload.userId,
      jobId: payload.jobId,
      deletedAt: null,
      status: { notIn: ['CANCELLED', 'REJECTED'] },
    },
    select: { id: true, status: true },
  });
  if (existing) {
    return {
      status: 'SKIPPED',
      applicationId: existing.id,
      reason: 'ACTIVE_APPLICATION_EXISTS',
    };
  }

  const job = await prisma.job.findFirst({
    where: { id: payload.jobId, userId: payload.userId, deletedAt: null },
  });
  if (!job || job.status === 'EXPIRED' || (job.expiresAt && job.expiresAt <= new Date())) {
    return { status: 'SKIPPED', reason: 'JOB_UNAVAILABLE' };
  }

  const resume = payload.resumeId
    ? await prisma.resume.findFirst({
        where: { id: payload.resumeId, userId: payload.userId, deletedAt: null },
      })
    : await prisma.resume.findFirst({
        where: { userId: payload.userId, isActive: true, deletedAt: null },
        orderBy: { version: 'desc' },
      });

  if (!resume || !resume.confirmedAt) {
    return { status: 'SKIPPED', reason: 'CONFIRMED_RESUME_MISSING' };
  }

  const profile = await prisma.professionalProfile.findUnique({
    where: { userId: payload.userId },
    include: {
      user: { select: { name: true } },
      experiences: true,
      skills: true,
      education: true,
      certifications: true,
    },
  });
  if (!profile) {
    return { status: 'SKIPPED', reason: 'PROFILE_MISSING' };
  }

  const writer =
    writerOverride !== undefined
      ? writerOverride
      : process.env.GEMINI_API_KEY
        ? new GeminiApplicationWriter()
        : null;

  let coverLetter: string | null = null;
  let aiMissingFields: string[] = [];

  if (writer) {
    const draft = await writer.draftApplication({
      profile: {
        fullName: profile.user.name,
        headline: profile.headline,
        summary: profile.summary,
        location: profile.location,
        experiences: profile.experiences.map((exp) => ({
          company: exp.company,
          role: exp.role,
          description: exp.description,
          startDate: exp.startDate?.toISOString().slice(0, 10) ?? null,
          endDate: exp.endDate?.toISOString().slice(0, 10) ?? null,
          isCurrent: exp.isCurrent,
        })),
        skills: profile.skills.map((skill) => ({
          name: skill.name,
          level: skill.level,
        })),
        education: profile.education.map((edu) => ({
          institution: edu.institution,
          degree: edu.degree,
          fieldOfStudy: edu.fieldOfStudy,
        })),
        certifications: profile.certifications.map((cert) => ({
          name: cert.name,
          issuer: cert.issuer,
        })),
      },
      job: {
        title: job.title,
        company: job.company,
        description: job.description,
      },
      questions: [],
    });
    coverLetter = draft.coverLetter;
    aiMissingFields = draft.missingFields;
  }

  try {
    const created = await createPreparedApplicationTx({
      userId: payload.userId,
      jobId: job.id,
      resumeId: resume.id,
      resumeVersion: resume.version,
      executionMode: 'BROWSER_ASSISTED',
      coverLetter,
      questions: [],
      aiMissingFields,
      actor: 'WORKER',
    });

    logger.info(
      { applicationId: created.id, jobId: job.id },
      'Prepared application draft in PENDING_REVIEW',
    );
    try {
      const notif = await createNotificationRecord({
        userId: payload.userId,
        type: 'PENDING_APPROVAL',
        title: `Candidatura pronta para revisão: ${job.title}`,
        body: `A candidatura para ${job.title} em ${job.company} está aguardando sua aprovação explícita.`,
        entityType: 'APPLICATION',
        entityId: created.id,
      });
      if (notif && notificationsQueue) {
        await notificationsQueue.add(
          'send-notification',
          { notificationId: notif.id, userId: payload.userId },
          { jobId: `notif:${notif.id}`, removeOnComplete: 50, removeOnFail: 50 },
        );
      }
    } catch (err) {
      logger.warn({ err }, 'Failed to emit PENDING_APPROVAL notification');
    }
    return { status: 'PREPARED', applicationId: created.id };
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      return { status: 'SKIPPED', reason: 'ACTIVE_APPLICATION_EXISTS' };
    }
    throw error;
  }
}

export function createPrepareProcessor(
  connection: Redis,
  logger: Logger,
  notificationsQueue?: Queue<NotificationJobPayload>,
): Worker<PrepareJobPayload> {
  return new Worker<PrepareJobPayload>(
    QUEUE_NAMES.APPLICATION_PREPARE,
    async (job: BullJob<PrepareJobPayload>) => {
      return processPrepareJob(job.data, logger, undefined, notificationsQueue);
    },
    { connection, concurrency: 2 },
  );
}
