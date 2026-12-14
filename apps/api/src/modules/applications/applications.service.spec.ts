import {
  BadRequestException,
  ConflictException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ApplicationDraftValidationError,
  type GeminiApplicationWriter,
} from '@job-search/ai';
import { prisma } from '@job-search/database';
import { ApplicationsService } from './applications.service';

describe('ApplicationsService', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('blocks duplicate active application for the same job (RN001)', async () => {
    vi.spyOn(prisma.job, 'findFirst').mockResolvedValueOnce({
      id: 'job-1',
      status: 'NEW',
      expiresAt: null,
    } as never);
    vi.spyOn(prisma.application, 'findFirst').mockResolvedValueOnce({
      id: 'app-1',
      status: 'PENDING_REVIEW',
    } as never);

    const service = new ApplicationsService(null);
    await expect(
      service.createApplication('user-1', { jobId: 'job-1' }),
    ).rejects.toThrow(ConflictException);
  });

  it('requires confirmed resume before creating application', async () => {
    vi.spyOn(prisma.job, 'findFirst').mockResolvedValueOnce({
      id: 'job-1',
      status: 'NEW',
      expiresAt: null,
    } as never);
    vi.spyOn(prisma.application, 'findFirst').mockResolvedValueOnce(null);
    vi.spyOn(prisma.resume, 'findFirst').mockResolvedValueOnce({
      id: 'res-1',
      version: 1,
      confirmedAt: null,
    } as never);

    const service = new ApplicationsService(null);
    await expect(
      service.createApplication('user-1', { jobId: 'job-1' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('maps ApplicationDraftValidationError to UnprocessableEntityException', async () => {
    vi.spyOn(prisma.job, 'findFirst').mockResolvedValueOnce({
      id: 'job-1',
      status: 'NEW',
      title: 'PM',
      company: 'Acme',
      description: 'Desc',
      expiresAt: null,
    } as never);
    vi.spyOn(prisma.application, 'findFirst').mockResolvedValueOnce(null);
    vi.spyOn(prisma.resume, 'findFirst').mockResolvedValueOnce({
      id: 'res-1',
      version: 1,
      confirmedAt: new Date(),
    } as never);
    vi.spyOn(prisma.professionalProfile, 'findUnique').mockResolvedValueOnce({
      id: 'prof-1',
      user: { name: 'Maria' },
      experiences: [],
      skills: [],
      education: [],
      certifications: [],
    } as never);

    const badWriter = {
      draftApplication: vi
        .fn()
        .mockRejectedValueOnce(new ApplicationDraftValidationError('JSON inválido')),
    } as unknown as GeminiApplicationWriter;

    const service = new ApplicationsService(badWriter);
    await expect(
      service.createApplication('user-1', { jobId: 'job-1' }),
    ).rejects.toThrow(UnprocessableEntityException);
  });
});
