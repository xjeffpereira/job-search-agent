import { Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';
import {
  Prisma,
  ingestNormalizedJobsForUser,
  prisma,
} from '@job-search/database';
import {
  parseJobAlertEmail,
  type NormalizedJobPayload,
} from '@job-search/integrations';
import type {
  EmailAlertIngestInput,
  EmailAlertWebhookInput,
  ListJobsQuery,
  ManualJobIngestInput,
} from '@job-search/shared';
import { JobAnalysisQueueService } from './job-analysis-queue.service';

@Injectable()
export class JobsService {
  constructor(
    @Optional()
    @Inject(JobAnalysisQueueService)
    private readonly analysisQueue?: JobAnalysisQueueService | null,
  ) {}
  async ingestNormalizedJobs(
    userId: string,
    sourceId: string,
    payloads: NormalizedJobPayload[],
  ): Promise<{ createdCount: number; duplicateCount: number; createdJobIds: string[] }> {
    const result = await ingestNormalizedJobsForUser(userId, sourceId, payloads);
    return {
      createdCount: result.createdCount,
      duplicateCount: result.duplicateCount,
      createdJobIds: result.createdJobIds,
    };
  }

  async ingestManualUrl(userId: string, input: ManualJobIngestInput) {
    let sourceId = input.sourceId;
    if (sourceId) {
      const source = await prisma.jobSource.findFirst({
        where: { id: sourceId, userId },
        select: { id: true },
      });
      if (!source) {
        throw new NotFoundException('Fonte de pesquisa não encontrada');
      }
    } else {
      const defaultSource = await prisma.jobSource.findFirst({
        where: { userId },
        orderBy: { tier: 'asc' },
        select: { id: true },
      });
      if (!defaultSource) {
        throw new NotFoundException('Nenhuma fonte configurada para o usuário');
      }
      sourceId = defaultSource.id;
    }

    const result = await this.ingestNormalizedJobs(userId, sourceId, [
      {
        externalId: null,
        url: input.url,
        title: input.title,
        company: input.company,
        description: input.description,
        modality: input.modality ?? null,
        contractType: input.contractType ?? null,
        seniority: input.seniority ?? null,
        location: input.location ?? null,
        salaryMin: input.salaryMin ?? null,
        salaryMax: input.salaryMax ?? null,
        salaryDisclosed: input.salaryMin != null || input.salaryMax != null,
        publishedAt: new Date(),
        expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
      },
    ]);

    const job = await prisma.job.findFirst({
      where: { userId, url: input.url, deletedAt: null },
      include: { source: true },
    });

    return {
      created: result.createdCount > 0,
      duplicate: result.duplicateCount > 0,
      job,
    };
  }

  async listJobs(userId: string, query: ListJobsQuery) {
    const where: Prisma.JobWhereInput = {
      userId,
      deletedAt: null,
      ...(query.status ? { status: query.status } : {}),
      ...(query.modality ? { modality: query.modality } : {}),
      ...(query.sourceId ? { sourceId: query.sourceId } : {}),
      ...(!query.includeDuplicates ? { duplicateOfJobId: null } : {}),
      ...(query.search
        ? {
            OR: [
              { title: { contains: query.search, mode: 'insensitive' } },
              { company: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const skip = (query.page - 1) * query.limit;
    const [items, total] = await Promise.all([
      prisma.job.findMany({
        where,
        skip,
        take: query.limit,
        orderBy: { createdAt: 'desc' },
        include: {
          source: {
            select: {
              id: true,
              provider: true,
              displayName: true,
              applyMode: true,
            },
          },
          analyses: {
            orderBy: { createdAt: 'desc' },
            take: 1,
            select: {
              id: true,
              score: true,
              classification: true,
              mandatoryRequirementsMet: true,
              recommendation: true,
              createdAt: true,
            },
          },
          applications: {
            where: { deletedAt: null, status: { notIn: ['CANCELLED', 'REJECTED'] } },
            take: 1,
            select: { id: true, status: true },
          },
        },
      }),
      prisma.job.count({ where }),
    ]);

    return {
      items,
      total,
      page: query.page,
      limit: query.limit,
    };
  }

  async getJob(userId: string, jobId: string) {
    const job = await prisma.job.findFirst({
      where: { id: jobId, userId, deletedAt: null },
      include: {
        source: true,
        analyses: { orderBy: { createdAt: 'desc' } },
        applications: {
          where: { deletedAt: null },
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    if (!job) {
      throw new NotFoundException('Vaga não encontrada');
    }

    return job;
  }

  async updateJobStatus(
    userId: string,
    jobId: string,
    status: 'NEW' | 'ANALYZED' | 'DISCARDED' | 'EXPIRED',
  ) {
    const existing = await prisma.job.findFirst({
      where: { id: jobId, userId, deletedAt: null },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException('Vaga não encontrada');
    }

    return prisma.job.update({
      where: { id: existing.id },
      data: { status, lastCheckedAt: new Date() },
    });
  }

  async softDeleteJob(userId: string, jobId: string): Promise<void> {
    const existing = await prisma.job.findFirst({
      where: { id: jobId, userId, deletedAt: null },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException('Vaga não encontrada');
    }

    await prisma.job.update({
      where: { id: existing.id },
      data: { deletedAt: new Date() },
    });
  }

  async ingestEmailAlert(userId: string, input: EmailAlertIngestInput) {
    const parsed = parseJobAlertEmail({
      from: input.from,
      subject: input.subject,
      html: input.html,
      text: input.text,
    });

    if (parsed.length === 0) {
      return {
        parsedCount: 0,
        createdCount: 0,
        duplicateCount: 0,
        enqueuedAnalysisCount: 0,
        providers: [] as string[],
        createdJobIds: [] as string[],
      };
    }

    const userSources = await prisma.jobSource.findMany({
      where: { userId },
      orderBy: { tier: 'asc' },
    });
    if (userSources.length === 0) {
      throw new NotFoundException('Nenhuma fonte configurada para o usuário');
    }

    const fallbackSource = userSources[0]!;
    const byProvider = new Map<string, NormalizedJobPayload[]>();
    for (const item of parsed) {
      const list = byProvider.get(item.provider) ?? [];
      list.push(item.job);
      byProvider.set(item.provider, list);
    }

    let createdCount = 0;
    let duplicateCount = 0;
    const createdJobIds: string[] = [];
    const nonDuplicateJobIds: string[] = [];
    const providers: string[] = [];

    for (const [provider, payloads] of byProvider.entries()) {
      providers.push(provider);
      const source =
        userSources.find((s) => s.provider === provider) ?? fallbackSource;
      const result = await ingestNormalizedJobsForUser(
        userId,
        source.id,
        payloads,
      );
      createdCount += result.createdCount;
      duplicateCount += result.duplicateCount;
      createdJobIds.push(...result.createdJobIds);
      nonDuplicateJobIds.push(...result.nonDuplicateJobIds);

      await prisma.jobSource.update({
        where: { id: source.id },
        data: {
          lastSyncAt: new Date(),
          lastSyncStatus: `EMAIL_ALERT (${result.createdCount} novas, ${result.duplicateCount} dup)`,
        },
      });
    }

    const enqueuedAnalysisCount =
      this.analysisQueue && nonDuplicateJobIds.length > 0
        ? await this.analysisQueue.enqueueMany(userId, nonDuplicateJobIds)
        : 0;

    return {
      parsedCount: parsed.length,
      createdCount,
      duplicateCount,
      enqueuedAnalysisCount,
      providers,
      createdJobIds,
    };
  }

  async ingestEmailAlertByEmail(input: EmailAlertWebhookInput) {
    const user = await prisma.user.findUnique({
      where: { email: input.userEmail.toLowerCase() },
      select: { id: true, deletedAt: true },
    });
    if (!user || user.deletedAt !== null) {
      throw new NotFoundException('Usuário não encontrado para ingestão de alerta');
    }
    return this.ingestEmailAlert(user.id, input);
  }
}
