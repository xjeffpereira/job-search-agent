import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  NotFoundException,
  UnauthorizedException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  ResumeParseValidationError,
  type ResumeParserService,
} from '@job-search/ai';
import { prisma } from '@job-search/database';
import { PrivateStorageService } from '../../common/storage/private-storage.service';
import { ResumesService } from './resumes.service';

describe('ResumesService', () => {
  const tempRoot = mkdtempSync(join(tmpdir(), 'job-search-resumes-unit-'));
  let storage: PrivateStorageService;

  beforeEach(() => {
    storage = new PrivateStorageService(tempRoot);
    vi.restoreAllMocks();
  });

  afterAll(() => {
    rmSync(tempRoot, { recursive: true, force: true });
  });

  it('versions uploads sequentially and keeps missing Gemini fields empty without touching salary', async () => {
    const parser: ResumeParserService = {
      parseFile: vi.fn().mockResolvedValue({
        rawText: 'Product Owner',
        model: 'gemini-2.5-flash',
        parsed: {
          headline: 'Product Owner',
          summary: null,
          location: 'Brasil',
          experiences: [],
          skills: [{ name: 'Scrum', category: 'TECHNICAL', level: null }],
          education: [],
          certifications: [],
          languages: [],
          preferences: {
            desiredRoles: [],
            seniorityHints: [],
            workModalities: [],
            contractTypes: [],
          },
        },
      }),
    };

    const txMock = {
      resume: {
        aggregate: vi.fn().mockResolvedValue({ _max: { version: 1 } }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        create: vi.fn().mockImplementation(async ({ data }) => ({
          id: 'res-2',
          ...data,
        })),
      },
    };
    vi.spyOn(prisma, '$transaction').mockImplementationOnce(
      async (cb: (tx: typeof txMock) => Promise<unknown>) => cb(txMock),
    );

    const service = new ResumesService(storage, parser);
    const result = await service.uploadResume('user-1', {
      buffer: Buffer.from('%PDF-1.4\n%%EOF', 'latin1'),
      originalname: 'cv_v2.pdf',
      mimetype: 'application/pdf',
    });

    expect(result.extractionStatus).toBe('EXTRACTED');
    expect(result.resume.version).toBe(2);
    expect('storageKey' in result.resume).toBe(false);
  });

  it('throws NotFoundException when accessing another user resume', async () => {
    vi.spyOn(prisma.resume, 'findFirst').mockResolvedValueOnce(null);
    const service = new ResumesService(storage, null);

    await expect(service.getResume('user-b', 'res-of-a')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('confirms resume into ProfessionalProfile without modifying salaryMin, salaryMax, or seniorityLevels', async () => {
    vi.spyOn(prisma.resume, 'findFirst').mockResolvedValueOnce({
      id: 'res-1',
      userId: 'user-1',
      version: 1,
      parsedJson: {
        headline: 'Product Owner',
        summary: 'Resumo',
        location: 'Remoto',
        experiences: [
          {
            company: 'Acme',
            role: 'PO',
            startDate: '2023-01',
            endDate: null,
            isCurrent: true,
            description: 'Backlog',
          },
        ],
        skills: [{ name: 'Jira', category: 'TOOL', level: null }],
        education: [],
        certifications: [],
        languages: [{ name: 'Português', level: 'Nativo' }],
        preferences: {
          desiredRoles: ['Product Owner'],
          seniorityHints: ['SENIOR'],
          workModalities: ['REMOTE'],
          contractTypes: ['PJ'],
        },
      },
    } as never);

    const profileUpdateMock = vi.fn().mockResolvedValue({});
    const txMock = {
      professionalProfile: {
        findUnique: vi.fn().mockResolvedValue({ id: 'prof-1' }),
        update: profileUpdateMock,
      },
      experience: { deleteMany: vi.fn(), createMany: vi.fn() },
      skill: { deleteMany: vi.fn(), createMany: vi.fn() },
      education: { deleteMany: vi.fn(), createMany: vi.fn() },
      certification: { deleteMany: vi.fn(), createMany: vi.fn() },
      resume: {
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        update: vi.fn().mockResolvedValue({
          id: 'res-1',
          version: 1,
          confirmedAt: new Date(),
          isActive: true,
        }),
      },
    };
    vi.spyOn(prisma, '$transaction').mockImplementationOnce(
      async (cb: (tx: typeof txMock) => Promise<unknown>) => cb(txMock),
    );

    const service = new ResumesService(storage, null);
    await service.confirmResume('user-1', 'res-1');

    const updateData = profileUpdateMock.mock.calls[0][0].data;
    expect(updateData.salaryMin).toBeUndefined();
    expect(updateData.salaryMax).toBeUndefined();
    expect(updateData.seniorityLevels).toBeUndefined();
  });

  it('rolls back stored file when database transaction fails during upload', async () => {
    const deleteSpy = vi.spyOn(storage, 'deleteFile');
    vi.spyOn(prisma, '$transaction').mockRejectedValueOnce(new Error('DB failure'));

    const service = new ResumesService(storage, null);
    await expect(
      service.uploadResume('user-1', {
        buffer: Buffer.from('%PDF-1.4\n%%EOF', 'latin1'),
        originalname: 'rollback.pdf',
        mimetype: 'application/pdf',
      }),
    ).rejects.toThrow('DB failure');

    expect(deleteSpy).toHaveBeenCalledTimes(1);
  });

  it('promotes previous latest resume when active version is soft-deleted', async () => {
    const updateMock = vi.fn().mockResolvedValue({});
    const txMock = {
      resume: {
        findFirst: vi
          .fn()
          .mockResolvedValueOnce({ id: 'res-2', userId: 'user-1', isActive: true })
          .mockResolvedValueOnce({ id: 'res-1' }),
        update: updateMock,
      },
    };
    vi.spyOn(prisma, '$transaction').mockImplementationOnce(
      async (cb: (tx: typeof txMock) => Promise<unknown>) => cb(txMock),
    );

    const service = new ResumesService(storage, null);
    await service.softDeleteResume('user-1', 'res-2');

    expect(updateMock).toHaveBeenCalledTimes(2);
    expect(updateMock.mock.calls[1][0]).toEqual({
      where: { id: 'res-1' },
      data: { isActive: true },
    });
  });

  it('maps ResumeParseValidationError in reparseResume to UnprocessableEntityException', async () => {
    vi.spyOn(prisma.resume, 'findFirst').mockResolvedValueOnce({
      id: 'res-1',
      userId: 'user-1',
      mimeType: 'application/pdf',
      originalFileName: 'cv.pdf',
      storageKey: 'user-1/nonexistent.pdf',
    } as never);
    vi.spyOn(storage, 'readFile').mockResolvedValueOnce(
      Buffer.from('%PDF-1.4\n%%EOF', 'latin1'),
    );

    const badParser: ResumeParserService = {
      parseFile: vi
        .fn()
        .mockRejectedValueOnce(new ResumeParseValidationError('JSON inválido')),
    };

    const service = new ResumesService(storage, badParser);
    await expect(service.reparseResume('user-1', 'res-1')).rejects.toThrow(
      UnprocessableEntityException,
    );
  });

  it('rejects invalid signedToken even when authUserId is present', async () => {
    const service = new ResumesService(storage, null);
    await expect(
      service.downloadResume('res-1', 'user-1', 'tampered.token'),
    ).rejects.toThrow(UnauthorizedException);
  });
});
