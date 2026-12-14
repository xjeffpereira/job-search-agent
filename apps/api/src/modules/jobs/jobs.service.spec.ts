import { beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '@job-search/database';
import { JobsService } from './jobs.service';

describe('JobsService', () => {
  let service: JobsService;

  beforeEach(() => {
    vi.restoreAllMocks();
    service = new JobsService();
  });

  it('detects same-source duplicates and cross-source duplicates via fingerprint', async () => {
    vi.spyOn(prisma.job, 'findFirst')
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'job-1' } as never)
      .mockResolvedValueOnce({ id: 'job-1' } as never);

    const createSpy = vi
      .spyOn(prisma.job, 'create')
      .mockResolvedValueOnce({ id: 'job-1' } as never)
      .mockResolvedValueOnce({ id: 'job-2' } as never);

    const res = await service.ingestNormalizedJobs('user-1', 'src-1', [
      {
        externalId: 'ext-1',
        url: 'https://a.com/1',
        title: 'Product Owner Pleno',
        company: 'Acme S.A.',
        description: 'Vaga PO',
        modality: 'REMOTE',
        contractType: 'CLT',
        seniority: 'PLENO',
        location: 'Brasil',
        salaryMin: null,
        salaryMax: null,
        salaryDisclosed: false,
        publishedAt: null,
        expiresAt: null,
      },
      {
        externalId: 'ext-2',
        url: 'https://b.com/1',
        title: 'Product Owner Pleno',
        company: 'Acme SA',
        description: 'Vaga PO cross-source',
        modality: 'REMOTE',
        contractType: 'CLT',
        seniority: 'PLENO',
        location: 'Brasil',
        salaryMin: null,
        salaryMax: null,
        salaryDisclosed: false,
        publishedAt: null,
        expiresAt: null,
      },
      {
        externalId: 'ext-1',
        url: 'https://a.com/1',
        title: 'Product Owner Pleno',
        company: 'Acme S.A.',
        description: 'Duplicada',
        modality: 'REMOTE',
        contractType: 'CLT',
        seniority: 'PLENO',
        location: 'Brasil',
        salaryMin: null,
        salaryMax: null,
        salaryDisclosed: false,
        publishedAt: null,
        expiresAt: null,
      },
    ]);

    expect(res.createdCount).toBe(2);
    expect(res.duplicateCount).toBe(1);
    expect(createSpy.mock.calls[1][0].data.duplicateOfJobId).toBe('job-1');
  });
});
