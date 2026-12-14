import { Prisma } from '@prisma/client';
import { computeDedupFingerprint } from '@job-search/shared/server';
import { prisma } from './index';

export interface IngestJobCandidate {
  externalId: string | null;
  url: string;
  title: string;
  company: string;
  description: string;
  modality: string | null;
  contractType: string | null;
  seniority: string | null;
  location: string | null;
  salaryMin: number | null;
  salaryMax: number | null;
  salaryDisclosed: boolean;
  publishedAt: Date | null;
  expiresAt: Date | null;
}

export interface IngestJobsResult {
  createdCount: number;
  duplicateCount: number;
  createdJobIds: string[];
  nonDuplicateJobIds: string[];
}

export async function ingestNormalizedJobsForUser(
  userId: string,
  sourceId: string,
  payloads: IngestJobCandidate[],
): Promise<IngestJobsResult> {
  let createdCount = 0;
  let duplicateCount = 0;
  const createdJobIds: string[] = [];
  const nonDuplicateJobIds: string[] = [];

  for (const item of payloads) {
    const fingerprint = computeDedupFingerprint(
      item.company,
      item.title,
      item.modality,
    );

    const existingSameSourceOrUrl = await prisma.job.findFirst({
      where: {
        userId,
        deletedAt: null,
        OR: [
          { url: item.url },
          ...(item.externalId
            ? [{ sourceId, externalId: item.externalId }]
            : []),
        ],
      },
      select: { id: true },
    });

    if (existingSameSourceOrUrl) {
      duplicateCount += 1;
      continue;
    }

    const crossSourceOriginal = await prisma.job.findFirst({
      where: {
        userId,
        deletedAt: null,
        dedupFingerprint: fingerprint,
        duplicateOfJobId: null,
      },
      select: { id: true },
    });

    try {
      const created = await prisma.job.create({
        data: {
          userId,
          sourceId,
          externalId: item.externalId,
          url: item.url,
          title: item.title,
          company: item.company,
          description: item.description,
          modality: item.modality as Prisma.JobCreateInput['modality'],
          contractType: item.contractType as Prisma.JobCreateInput['contractType'],
          seniority: item.seniority as Prisma.JobCreateInput['seniority'],
          location: item.location,
          salaryMin: item.salaryMin,
          salaryMax: item.salaryMax,
          salaryDisclosed: item.salaryDisclosed,
          dedupFingerprint: fingerprint,
          duplicateOfJobId: crossSourceOriginal?.id ?? null,
          publishedAt: item.publishedAt,
          expiresAt: item.expiresAt,
          lastCheckedAt: new Date(),
        },
        select: { id: true },
      });
      createdCount += 1;
      createdJobIds.push(created.id);
      if (!crossSourceOriginal) {
        nonDuplicateJobIds.push(created.id);
      }
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        duplicateCount += 1;
        continue;
      }
      throw error;
    }
  }

  return { createdCount, duplicateCount, createdJobIds, nonDuplicateJobIds };
}
