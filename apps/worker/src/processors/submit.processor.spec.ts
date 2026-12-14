import pino from 'pino';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExecutionAdapter } from '@job-search/automation';
import { buildApprovedSnapshot, prisma } from '@job-search/database';
import { processSubmitJob } from './submit.processor';

describe('SubmitProcessor', () => {
  const logger = pino({ enabled: false });

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('blocks submission when approvedContentHash does not match current content (RN007)', async () => {
    vi.spyOn(prisma.application, 'findFirst').mockResolvedValueOnce({
      id: 'app-1',
      userId: 'user-1',
      jobId: 'job-1',
      resumeId: 'res-1',
      resumeVersion: 1,
      status: 'APPROVED',
      executionMode: 'BROWSER_ASSISTED',
      coverLetter: 'Texto alterado',
      approvedContentHash: 'stale-hash',
      approvedAt: new Date(),
      idempotencyKey: 'idem-1',
      user: { name: 'Maria', email: 'maria@test.local' },
      job: {
        url: 'https://example.com/job/1',
        title: 'PO',
        company: 'Acme',
        status: 'NEW',
        deletedAt: null,
        expiresAt: null,
        source: {},
      },
      responses: [],
    } as never);
    vi.spyOn(prisma.automationConfig, 'findUnique').mockResolvedValueOnce(null);
    vi.spyOn(prisma.application, 'count').mockResolvedValue(0);
    vi.spyOn(prisma.applicationLog, 'create').mockResolvedValueOnce({} as never);

    const fakeAdapter: ExecutionAdapter = {
      mode: 'BROWSER_ASSISTED',
      checkAvailability: vi.fn().mockResolvedValue(true),
      submit: vi.fn(),
    };

    const res = await processSubmitJob(
      { userId: 'user-1', applicationId: 'app-1' },
      logger,
      fakeAdapter,
    );

    expect(res.status).toBe('BLOCKED');
    expect(res.reason).toContain('RN007');
    expect(fakeAdapter.submit).not.toHaveBeenCalled();
  });

  it('claims APPROVED application atomically and records SUBMITTED with confirmation', async () => {
    const approvedAt = new Date();
    const { contentHash } = buildApprovedSnapshot({
      applicationId: 'app-1',
      jobId: 'job-1',
      resumeId: 'res-1',
      resumeVersion: 1,
      executionMode: 'BROWSER_ASSISTED',
      coverLetter: 'Carta aprovada',
      responses: [],
      approvedAt: approvedAt.toISOString(),
    });

    vi.spyOn(prisma.application, 'findFirst').mockResolvedValueOnce({
      id: 'app-1',
      userId: 'user-1',
      jobId: 'job-1',
      resumeId: 'res-1',
      resumeVersion: 1,
      status: 'APPROVED',
      executionMode: 'BROWSER_ASSISTED',
      coverLetter: 'Carta aprovada',
      approvedContentHash: contentHash,
      approvedAt,
      idempotencyKey: 'idem-1',
      user: { name: 'Maria', email: 'maria@test.local' },
      job: {
        url: 'https://example.com/job/1',
        title: 'PO',
        company: 'Acme',
        status: 'NEW',
        deletedAt: null,
        expiresAt: null,
        source: {},
      },
      responses: [],
    } as never);
    vi.spyOn(prisma.automationConfig, 'findUnique').mockResolvedValueOnce(null);
    vi.spyOn(prisma.application, 'count').mockResolvedValue(0);
    vi.spyOn(prisma.application, 'updateMany').mockResolvedValueOnce({ count: 1 });
    vi.spyOn(prisma.applicationLog, 'create').mockResolvedValue({} as never);
    vi.spyOn(prisma, '$transaction').mockImplementationOnce(async (cb) =>
      cb({
        application: { update: vi.fn().mockResolvedValue({}) },
        applicationLog: { create: vi.fn().mockResolvedValue({}) },
      } as never),
    );

    const fakeAdapter: ExecutionAdapter = {
      mode: 'BROWSER_ASSISTED',
      checkAvailability: vi.fn().mockResolvedValue(true),
      submit: vi.fn().mockResolvedValue({
        outcome: 'SUBMITTED',
        eventType: 'SUBMITTED_CONFIRMED',
        confirmationRef: 'CONF-123',
        reason: 'Confirmado',
      }),
    };

    const res = await processSubmitJob(
      { userId: 'user-1', applicationId: 'app-1' },
      logger,
      fakeAdapter,
    );

    expect(res.status).toBe('SUBMITTED');
    expect(fakeAdapter.submit).toHaveBeenCalledTimes(1);
  });
});
