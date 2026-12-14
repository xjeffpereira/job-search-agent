import { beforeEach, describe, expect, it, vi } from 'vitest';
import pino from 'pino';
import type { GeminiJobAnalyzer } from '@job-search/ai';
import { prisma } from '@job-search/database';
import { processAnalysisJob, resolveAnalysisRateLimit } from './analysis.processor';

describe('analysis.processor', () => {
  const logger = pino({ enabled: false });

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('persists analysis with resumeVersion and enqueues prepare when score >= 75 and mandatory met', async () => {
    vi.spyOn(prisma.job, 'findFirst').mockResolvedValueOnce({
      id: '11111111-1111-1111-1111-111111111111',
      userId: '22222222-2222-2222-2222-222222222222',
      title: 'Product Owner',
      company: 'Acme',
      description: 'Scrum',
      modality: 'REMOTE',
      salaryDisclosed: false,
      status: 'NEW',
    } as never);
    vi.spyOn(prisma.resume, 'findFirst').mockResolvedValueOnce({
      id: 'res-1',
      version: 3,
    } as never);
    vi.spyOn(prisma.professionalProfile, 'findUnique').mockResolvedValueOnce({
      id: 'prof-1',
      experiences: [],
      skills: [],
      education: [],
      certifications: [],
    } as never);
    vi.spyOn(prisma.searchConfig, 'findFirst').mockResolvedValueOnce({
      minCompatibilityScore: 75,
      excludedKeywords: [],
      modalities: ['REMOTE'],
    } as never);

    const upsertMock = vi.fn().mockResolvedValue({});
    const jobUpdateMock = vi.fn().mockResolvedValue({});
    vi.spyOn(prisma, '$transaction').mockImplementationOnce(
      async (cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          jobAnalysis: { upsert: upsertMock },
          job: { update: jobUpdateMock },
        }),
    );

    const mockAnalyzer = {
      analyzeJob: vi.fn().mockResolvedValue({
        model: 'gemini-2.5-flash',
        promptVersion: 'v1.0.0',
        tokensUsed: 320,
        output: {
          score: 88,
          classification: 'HIGH',
          salaryDisclosed: false,
          appliedWeights: {
            experience: 33.33,
            skills: 27.78,
            seniority: 16.67,
            education: 11.11,
            modalityLocation: 11.11,
            compensation: 0,
          },
          strengths: ['Scrum'],
          gaps: [],
          missingMandatoryRequirements: [],
          mandatoryRequirementsMet: true,
          recommendation: 'RECOMMEND',
          explanation: 'Alta aderência.',
        },
      }),
    } as unknown as GeminiJobAnalyzer;

    const enqueuePrepare = vi.fn().mockResolvedValue(undefined);
    const res = await processAnalysisJob(
      {
        jobId: '11111111-1111-1111-1111-111111111111',
        userId: '22222222-2222-2222-2222-222222222222',
      },
      logger,
      mockAnalyzer,
      { enqueuePrepare },
    );

    expect(res.status).toBe('ANALYZED');
    expect(res.score).toBe(88);
    expect(upsertMock.mock.calls[0][0].create.resumeVersion).toBe(3);
    expect(enqueuePrepare).toHaveBeenCalledTimes(1);
  });

  it('resolves analysis rate-limit defaults, custom values, and invalid fallbacks', () => {
    expect(resolveAnalysisRateLimit({})).toEqual({
      max: 10,
      duration: 60_000,
    });

    expect(
      resolveAnalysisRateLimit({
        JOB_ANALYSIS_RATE_LIMIT_MAX: '12',
        JOB_ANALYSIS_RATE_LIMIT_DURATION_MS: '45000',
      }),
    ).toEqual({
      max: 12,
      duration: 45_000,
    });

    expect(
      resolveAnalysisRateLimit({
        JOB_ANALYSIS_RATE_LIMIT_MAX: '0',
        JOB_ANALYSIS_RATE_LIMIT_DURATION_MS: '500',
      }),
    ).toEqual({
      max: 10,
      duration: 60_000,
    });

    expect(
      resolveAnalysisRateLimit({
        JOB_ANALYSIS_RATE_LIMIT_MAX: 'abc',
        JOB_ANALYSIS_RATE_LIMIT_DURATION_MS: '-100',
      }),
    ).toEqual({
      max: 10,
      duration: 60_000,
    });
  });
});
