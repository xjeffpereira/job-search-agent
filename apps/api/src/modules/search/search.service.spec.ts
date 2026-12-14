import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { prisma } from '@job-search/database';
import type { SearchQueueService } from './search-queue.service';
import { SearchService, computeNextRunAt } from './search.service';

describe('SearchService', () => {
  let queueMock: SearchQueueService;
  let service: SearchService;

  beforeEach(() => {
    vi.restoreAllMocks();
    queueMock = {
      hasPendingJobForConfig: vi.fn().mockResolvedValue(false),
      enqueueSearch: vi.fn().mockResolvedValue({
        jobId: 'bull-job-1',
        queue: 'job-search',
        enqueuedAt: '2026-12-14T12:00:00.000Z',
      }),
      removeJob: vi.fn().mockResolvedValue(undefined),
    } as unknown as SearchQueueService;
    service = new SearchService(queueMock);
  });

  it('computes nextRunAt only when active and not paused', () => {
    const now = new Date('2026-12-14T12:00:00.000Z');
    expect(computeNextRunAt(true, false, 120, now)?.toISOString()).toBe(
      '2026-12-14T14:00:00.000Z',
    );
    expect(computeNextRunAt(false, false, 120, now)).toBeNull();
    expect(computeNextRunAt(true, true, 120, now)).toBeNull();
  });

  it('rejects partial salary update when salaryMin exceeds stored salaryMax', async () => {
    vi.spyOn(prisma.searchConfig, 'findFirst').mockResolvedValueOnce({
      id: 'cfg-1',
      userId: 'user-1',
      salaryMin: 6353,
      salaryMax: 8453,
      isActive: true,
      isPaused: false,
      intervalMinutes: 120,
    } as never);

    await expect(
      service.updateConfig('user-1', 'cfg-1', { salaryMin: 12000 }),
    ).rejects.toThrow(BadRequestException);
  });

  it('blocks manual search when global automation is paused (RN015)', async () => {
    vi.spyOn(prisma.searchConfig, 'findFirst').mockResolvedValueOnce({
      id: 'cfg-1',
      userId: 'user-1',
      isActive: true,
      isPaused: false,
      intervalMinutes: 120,
    } as never);
    vi.spyOn(prisma.automationConfig, 'findUnique').mockResolvedValueOnce({
      isPaused: true,
    } as never);

    await expect(
      service.triggerManualSearch('user-1', 'cfg-1'),
    ).rejects.toThrow(ConflictException);
  });

  it('blocks manual search when config is inactive, no sources exist, or only non-searchable sources are enabled', async () => {
    vi.spyOn(prisma.searchConfig, 'findFirst').mockResolvedValueOnce({
      id: 'cfg-1',
      userId: 'user-1',
      isActive: false,
      isPaused: false,
      intervalMinutes: 120,
    } as never);
    vi.spyOn(prisma.automationConfig, 'findUnique').mockResolvedValueOnce({
      isPaused: false,
    } as never);

    await expect(
      service.triggerManualSearch('user-1', 'cfg-1'),
    ).rejects.toThrow(BadRequestException);

    vi.spyOn(prisma.searchConfig, 'findFirst').mockResolvedValueOnce({
      id: 'cfg-1',
      userId: 'user-1',
      isActive: true,
      isPaused: false,
      intervalMinutes: 120,
    } as never);
    vi.spyOn(prisma.automationConfig, 'findUnique').mockResolvedValueOnce({
      isPaused: false,
    } as never);
    vi.spyOn(prisma.jobSource, 'findMany').mockResolvedValueOnce([
      {
        id: 'src-li',
        provider: 'LINKEDIN',
        displayName: 'LinkedIn',
        searchAvailable: false,
        applyMode: 'BROWSER_ASSISTED',
      },
    ] as never);

    await expect(
      service.triggerManualSearch('user-1', 'cfg-1'),
    ).rejects.toThrow(BadRequestException);
  });

  it('prevents duplicate concurrent runs for the same searchConfigId', async () => {
    vi.spyOn(prisma.searchConfig, 'findFirst').mockResolvedValueOnce({
      id: 'cfg-1',
      userId: 'user-1',
      isActive: true,
      isPaused: false,
      intervalMinutes: 120,
    } as never);
    vi.spyOn(prisma.automationConfig, 'findUnique').mockResolvedValueOnce({
      isPaused: false,
    } as never);
    vi.spyOn(prisma.jobSource, 'findMany').mockResolvedValueOnce([
      {
        id: 'src-1',
        provider: 'CAREER_SITE',
        displayName: 'ATS Públicos',
        searchAvailable: true,
        applyMode: 'BROWSER_ASSISTED',
      },
    ] as never);
    (queueMock.hasPendingJobForConfig as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      true,
    );

    await expect(
      service.triggerManualSearch('user-1', 'cfg-1'),
    ).rejects.toThrow(ConflictException);
  });

  it('deduplicates sourceIds, enqueues only searchable sources, and rolls back job if DB update fails', async () => {
    vi.spyOn(prisma.searchConfig, 'findFirst').mockResolvedValueOnce({
      id: 'cfg-1',
      userId: 'user-1',
      isActive: true,
      isPaused: false,
      intervalMinutes: 120,
    } as never);
    vi.spyOn(prisma.automationConfig, 'findUnique').mockResolvedValueOnce({
      isPaused: false,
    } as never);
    vi.spyOn(prisma.jobSource, 'findMany').mockResolvedValueOnce([
      {
        id: 'src-1',
        provider: 'CAREER_SITE',
        displayName: 'ATS Públicos',
        searchAvailable: true,
        applyMode: 'BROWSER_ASSISTED',
      },
    ] as never);
    const updateSpy = vi
      .spyOn(prisma.searchConfig, 'update')
      .mockResolvedValueOnce({} as never);

    const res = await service.triggerManualSearch('user-1', 'cfg-1', {
      sourceIds: ['src-1', 'src-1'],
    });
    expect(res.status).toBe('ENQUEUED');
    expect(res.jobId).toBe('bull-job-1');
    expect(updateSpy).toHaveBeenCalledTimes(1);

    // Rollback on DB failure
    vi.spyOn(prisma.searchConfig, 'findFirst').mockResolvedValueOnce({
      id: 'cfg-1',
      userId: 'user-1',
      isActive: true,
      isPaused: false,
      intervalMinutes: 120,
    } as never);
    vi.spyOn(prisma.automationConfig, 'findUnique').mockResolvedValueOnce({
      isPaused: false,
    } as never);
    vi.spyOn(prisma.jobSource, 'findMany').mockResolvedValueOnce([
      {
        id: 'src-1',
        provider: 'CAREER_SITE',
        displayName: 'ATS Públicos',
        searchAvailable: true,
        applyMode: 'BROWSER_ASSISTED',
      },
    ] as never);
    vi.spyOn(prisma.searchConfig, 'update').mockRejectedValueOnce(new Error('DB write fail'));

    await expect(
      service.triggerManualSearch('user-1', 'cfg-1'),
    ).rejects.toThrow('DB write fail');
    expect(queueMock.removeJob).toHaveBeenCalledWith('bull-job-1');
  });

  it('rejects applyMode API when apiApplyAvailable is false and restricts configJson to CAREER_SITE', async () => {
    vi.spyOn(prisma.jobSource, 'findFirst').mockResolvedValueOnce({
      id: 'src-cs',
      userId: 'user-1',
      provider: 'CAREER_SITE',
      displayName: 'Sites de Empresas e ATS Públicos',
      integrationMethod: 'OFFICIAL_API',
    } as never);

    await expect(
      service.updateSource('user-1', 'src-cs', { applyMode: 'API' }),
    ).rejects.toThrow(BadRequestException);

    vi.spyOn(prisma.jobSource, 'findFirst').mockResolvedValueOnce({
      id: 'src-li',
      userId: 'user-1',
      provider: 'LINKEDIN',
      displayName: 'LinkedIn',
      integrationMethod: 'ASSISTED_ONLY',
    } as never);

    await expect(
      service.updateSource('user-1', 'src-li', {
        configJson: { arbitrary: 'data' },
      }),
    ).rejects.toThrow(BadRequestException);

    vi.spyOn(prisma.searchConfig, 'findFirst').mockResolvedValueOnce(null);
    await expect(service.getConfig('user-b', 'cfg-a')).rejects.toThrow(
      NotFoundException,
    );
  });
});
