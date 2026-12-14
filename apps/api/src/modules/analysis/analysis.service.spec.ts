import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BadRequestException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  JobAnalysisValidationError,
  type GeminiJobAnalyzer,
} from '@job-search/ai';
import { prisma } from '@job-search/database';
import { AnalysisService } from './analysis.service';

describe('AnalysisService', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('requires an active resume before analyzing (RN003) and rejects expired jobs', async () => {
    vi.spyOn(prisma.job, 'findFirst').mockResolvedValueOnce({
      id: 'job-1',
      status: 'EXPIRED',
      expiresAt: null,
    } as never);

    const service = new AnalysisService(null);
    await expect(service.analyzeJobForUser('user-1', 'job-1')).rejects.toThrow(
      BadRequestException,
    );

    vi.spyOn(prisma.job, 'findFirst').mockResolvedValueOnce({
      id: 'job-1',
      status: 'NEW',
      expiresAt: null,
    } as never);
    vi.spyOn(prisma.resume, 'findFirst').mockResolvedValueOnce(null);

    await expect(service.analyzeJobForUser('user-1', 'job-1')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('maps JobAnalysisValidationError to UnprocessableEntityException', async () => {
    vi.spyOn(prisma.job, 'findFirst').mockResolvedValueOnce({
      id: 'job-1',
      status: 'NEW',
      title: 'PO',
      company: 'Acme',
      description: 'Scrum',
      modality: 'REMOTE',
      salaryDisclosed: false,
      expiresAt: null,
    } as never);
    vi.spyOn(prisma.resume, 'findFirst').mockResolvedValueOnce({
      id: 'res-1',
      version: 2,
      confirmedAt: new Date(),
    } as never);
    vi.spyOn(prisma.professionalProfile, 'findUnique').mockResolvedValueOnce({
      id: 'prof-1',
      experiences: [],
      skills: [],
      education: [],
      certifications: [],
    } as never);
    vi.spyOn(prisma.searchConfig, 'findFirst').mockResolvedValueOnce(null);

    const badAnalyzer = {
      analyzeJob: vi
        .fn()
        .mockRejectedValueOnce(new JobAnalysisValidationError('JSON inválido')),
    } as unknown as GeminiJobAnalyzer;

    const service = new AnalysisService(badAnalyzer);
    await expect(service.analyzeJobForUser('user-1', 'job-1')).rejects.toThrow(
      UnprocessableEntityException,
    );
  });
});
