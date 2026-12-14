import { randomUUID } from 'node:crypto';
import type { ExecutionMode } from '@prisma/client';
import { computeContentHash } from '@job-search/shared/server';
import { prisma } from './index';

export interface PrepareQuestionInput {
  key: string;
  label: string;
  required: boolean;
  answerText?: string | null;
}

export interface ApprovedSnapshotPayload {
  applicationId: string;
  jobId: string;
  resumeId: string;
  resumeVersion: number;
  executionMode: ExecutionMode;
  coverLetter: string;
  responses: Array<{
    questionKey: string;
    questionLabel: string;
    answerText: string | null;
    isRequired: boolean;
  }>;
  approvedAt: string;
}

export function computeMissingFields(
  coverLetter: string | null | undefined,
  responses: Array<{
    questionKey: string;
    isRequired: boolean;
    answerText: string | null | undefined;
  }>,
): string[] {
  const missing: string[] = [];
  if (!coverLetter || coverLetter.trim().length === 0) {
    missing.push('coverLetter');
  }
  for (const response of responses) {
    if (response.isRequired && (!response.answerText || response.answerText.trim().length === 0)) {
      missing.push(response.questionKey);
    }
  }
  return Array.from(new Set(missing));
}

export function buildApprovedSnapshot(
  input: ApprovedSnapshotPayload,
): { snapshot: ApprovedSnapshotPayload; contentHash: string } {
  const normalized: ApprovedSnapshotPayload = {
    applicationId: input.applicationId,
    jobId: input.jobId,
    resumeId: input.resumeId,
    resumeVersion: input.resumeVersion,
    executionMode: input.executionMode,
    coverLetter: input.coverLetter,
    responses: [...input.responses]
      .sort((a, b) => a.questionKey.localeCompare(b.questionKey))
      .map((item) => ({
        questionKey: item.questionKey,
        questionLabel: item.questionLabel,
        answerText: item.answerText ?? null,
        isRequired: item.isRequired,
      })),
    approvedAt: input.approvedAt,
  };

  // Hash covers the content fields; approvedAt is excluded from the content hash
  // so identical content produces a deterministic hash regardless of timestamp.
  const contentHash = computeContentHash({
    applicationId: normalized.applicationId,
    jobId: normalized.jobId,
    resumeId: normalized.resumeId,
    resumeVersion: normalized.resumeVersion,
    executionMode: normalized.executionMode,
    coverLetter: normalized.coverLetter,
    responses: normalized.responses,
  });

  return { snapshot: normalized, contentHash };
}

export interface CreatePreparedApplicationParams {
  userId: string;
  jobId: string;
  resumeId: string;
  resumeVersion: number;
  executionMode: ExecutionMode;
  coverLetter: string | null;
  questions: PrepareQuestionInput[];
  aiMissingFields?: string[];
  actor: 'USER' | 'WORKER' | 'SYSTEM';
}

export async function createPreparedApplicationTx(
  params: CreatePreparedApplicationParams,
) {
  return prisma.$transaction(async (tx) => {
    const created = await tx.application.create({
      data: {
        userId: params.userId,
        jobId: params.jobId,
        resumeId: params.resumeId,
        resumeVersion: params.resumeVersion,
        status: 'DRAFT',
        executionMode: params.executionMode,
        coverLetter: params.coverLetter,
        missingFields: [],
        idempotencyKey: randomUUID(),
      },
    });

    await tx.applicationLog.create({
      data: {
        applicationId: created.id,
        eventType: 'DRAFT_CREATED',
        previousStatus: null,
        newStatus: 'DRAFT',
        actor: params.actor,
        message: 'Candidatura criada em rascunho (DRAFT)',
      },
    });

    if (params.questions.length > 0) {
      await tx.applicationResponse.createMany({
        data: params.questions.map((question) => ({
          applicationId: created.id,
          questionKey: question.key,
          questionLabel: question.label,
          answerText: question.answerText ?? '',
          isRequired: question.required,
          source: question.answerText ? 'AI_SUGGESTED' : 'USER_EDITED',
        })),
      });
    }

    const computedMissing = computeMissingFields(
      params.coverLetter,
      params.questions.map((q) => ({
        questionKey: q.key,
        isRequired: q.required,
        answerText: q.answerText ?? null,
      })),
    );
    const missingFields = Array.from(
      new Set([...(params.aiMissingFields ?? []), ...computedMissing]),
    );

    await tx.application.update({
      where: { id: created.id },
      data: {
        status: 'PENDING_REVIEW',
        missingFields,
      },
    });

    await tx.applicationLog.create({
      data: {
        applicationId: created.id,
        eventType: 'PREPARED_FOR_REVIEW',
        previousStatus: 'DRAFT',
        newStatus: 'PENDING_REVIEW',
        actor: params.actor,
        message:
          missingFields.length > 0
            ? `Candidatura preparada com pendências (${missingFields.join(', ')})`
            : 'Candidatura preparada e aguardando aprovação explícita',
      },
    });

    return tx.application.findFirstOrThrow({
      where: { id: created.id },
      include: {
        job: {
          include: {
            source: {
              select: {
                id: true,
                displayName: true,
                provider: true,
                integrationMethod: true,
              },
            },
            analyses: {
              orderBy: { createdAt: 'desc' },
              take: 1,
            },
          },
        },
        resume: {
          select: {
            id: true,
            originalFileName: true,
            version: true,
            isActive: true,
            confirmedAt: true,
          },
        },
        responses: {
          orderBy: { questionKey: 'asc' },
        },
        logs: {
          orderBy: { createdAt: 'desc' },
        },
      },
    });
  });
}
