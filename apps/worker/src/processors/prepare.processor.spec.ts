import pino from 'pino';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '@job-search/database';
import { processPrepareJob } from './prepare.processor';

describe('PrepareProcessor', () => {
  const logger = pino({ enabled: false });

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('skips idempotently when an active application already exists', async () => {
    vi.spyOn(prisma.application, 'findFirst').mockResolvedValueOnce({
      id: 'app-existing',
      status: 'PENDING_REVIEW',
    } as never);

    const result = await processPrepareJob(
      { userId: 'user-1', jobId: 'job-1' },
      logger,
      null,
    );

    expect(result).toEqual({
      status: 'SKIPPED',
      applicationId: 'app-existing',
      reason: 'ACTIVE_APPLICATION_EXISTS',
    });
  });
});
