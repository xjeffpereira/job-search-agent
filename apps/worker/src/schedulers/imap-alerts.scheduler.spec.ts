import type { Queue } from 'bullmq';
import pino from 'pino';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '@job-search/database';
import { processImapAlertMessages } from './imap-alerts.scheduler';

describe('ImapAlertsScheduler', () => {
  const logger = pino({ enabled: false });

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('ingests job alert emails, ignores unrelated emails, and enqueues analysis', async () => {
    vi.spyOn(prisma.jobSource, 'findMany').mockResolvedValueOnce([
      { id: 'src-li', provider: 'LINKEDIN' },
      { id: 'src-in', provider: 'INDEED' },
    ] as never);
    const ingestMock = vi.fn().mockResolvedValueOnce({
      createdCount: 1,
      duplicateCount: 0,
      createdJobIds: ['job-li-1'],
      nonDuplicateJobIds: ['job-li-1'],
    });
    vi.spyOn(prisma.jobSource, 'update').mockResolvedValueOnce({} as never);

    const analysisQueue = {
      add: vi.fn().mockResolvedValue({ id: 'analyze-job-li-1' }),
    } as unknown as Queue;

    const result = await processImapAlertMessages(
      [
        {
          uid: 101,
          email: {
            from: 'jobalerts@linkedin.com',
            subject: 'Vagas para Product Owner',
            html: '<a href="https://www.linkedin.com/comm/jobs/view/555666777/">Product Owner - Acme</a>',
          },
        },
        {
          uid: 102,
          email: {
            from: 'friends@personal.com',
            subject: 'Almoço sexta',
            text: 'Bora almoçar às 12h?',
          },
        },
      ],
      'user-1',
      analysisQueue,
      logger,
      ingestMock,
    );

    expect(result).toEqual({
      processedUids: [101],
      createdCount: 1,
      duplicateCount: 0,
      enqueuedAnalysisCount: 1,
    });
    expect(analysisQueue.add).toHaveBeenCalledTimes(1);
  });
});
