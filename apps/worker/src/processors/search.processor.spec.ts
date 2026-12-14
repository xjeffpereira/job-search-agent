import { beforeEach, describe, expect, it, vi } from 'vitest';
import pino from 'pino';
import { prisma } from '@job-search/database';
import { processSearchJob } from './search.processor';

describe('search.processor', () => {
  const logger = pino({ enabled: false });

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('skips execution when global automation is paused (RN015)', async () => {
    vi.spyOn(prisma.automationConfig, 'findUnique').mockResolvedValueOnce({
      isPaused: true,
    } as never);

    const res = await processSearchJob(
      {
        searchConfigId: 'cfg-1',
        userId: 'user-1',
        trigger: 'MANUAL',
        requestedAt: new Date().toISOString(),
      },
      logger,
    );

    expect(res.createdJobIds).toEqual([]);
  });

  it('records source failure without crashing when an external source returns 503', async () => {
    vi.spyOn(prisma.automationConfig, 'findUnique').mockResolvedValueOnce({
      isPaused: false,
    } as never);
    vi.spyOn(prisma.searchConfig, 'findFirst').mockResolvedValueOnce({
      id: 'cfg-1',
      userId: 'user-1',
      isActive: true,
      roles: ['Product Owner'],
      keywords: [],
      location: null,
    } as never);
    vi.spyOn(prisma.jobSource, 'findMany').mockResolvedValueOnce([
      {
        id: 'src-1',
        provider: 'CAREER_SITE',
        configJson: { greenhouseBoards: ['down-board'] },
      },
    ] as never);
    const updateSourceSpy = vi
      .spyOn(prisma.jobSource, 'update')
      .mockResolvedValueOnce({} as never);

    const failingFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 503,
    }) as unknown as typeof fetch;

    const res = await processSearchJob(
      {
        searchConfigId: 'cfg-1',
        userId: 'user-1',
        trigger: 'SCHEDULED',
        requestedAt: new Date().toISOString(),
      },
      logger,
      undefined,
      failingFetch,
    );

    expect(res.errors).toHaveLength(1);
    expect(updateSourceSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          lastSyncStatus: expect.stringContaining('PARTIAL'),
        }),
      }),
    );
  });
});
