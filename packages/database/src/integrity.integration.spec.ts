import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Prisma, prisma } from './index';
import { computeDedupFingerprint, hashPassword } from '@job-search/shared/server';

describe('Database schema integrity and partial unique indexes', () => {
  const suffix = randomUUID().slice(0, 8);
  let userId = '';
  let sourceId = '';
  let resumeId = '';
  let jobId = '';

  beforeAll(async () => {
    const user = await prisma.user.create({
      data: {
        email: `integrity-${suffix}@test.local`,
        name: 'Integrity Test',
        passwordHash: await hashPassword('StrongPass123!'),
        lgpdConsentAt: new Date(),
        aiDataDisclosureAcceptedAt: new Date(),
        professionalProfile: {
          create: {
            targetRoles: ['Product Owner'],
            seniorityLevels: ['PLENO'],
            workModalities: ['REMOTE'],
            contractTypes: ['CLT'],
          },
        },
        notificationConfig: { create: {} },
        automationConfig: { create: {} },
      },
    });
    userId = user.id;

    const source = await prisma.jobSource.create({
      data: {
        userId,
        provider: 'CAREER_SITE',
        displayName: 'ATS Público Teste',
        tier: 'TIER_1_AUTHORIZED',
        integrationMethod: 'OFFICIAL_API',
        searchAvailable: true,
        applyMode: 'BROWSER_ASSISTED',
      },
    });
    sourceId = source.id;

    const resume = await prisma.resume.create({
      data: {
        userId,
        version: 1,
        originalFileName: 'cv.pdf',
        mimeType: 'application/pdf',
        fileSizeBytes: 1024,
        fileSha256: 'a'.repeat(64),
        storageKey: `private/${suffix}.pdf`,
      },
    });
    resumeId = resume.id;

    const job = await prisma.job.create({
      data: {
        userId,
        sourceId,
        externalId: `ext-${suffix}`,
        url: `https://example.com/jobs/${suffix}`,
        title: 'Product Owner Pleno',
        company: 'Acme Tech',
        description: 'Vaga remota para Product Owner.',
        modality: 'REMOTE',
        dedupFingerprint: computeDedupFingerprint('Acme Tech', 'Product Owner Pleno', 'REMOTE'),
      },
    });
    jobId = job.id;
  });

  afterAll(async () => {
    if (userId) {
      await prisma.application.deleteMany({ where: { userId } });
      await prisma.job.deleteMany({ where: { userId } });
      await prisma.resume.deleteMany({ where: { userId } });
      await prisma.jobSource.deleteMany({ where: { userId } });
      await prisma.user.deleteMany({ where: { id: userId } });
    }
    await prisma.$disconnect();
  });

  it('rejects a second active application for the same job (RN001) and allows after cancellation', async () => {
    const first = await prisma.application.create({
      data: {
        userId,
        jobId,
        resumeId,
        resumeVersion: 1,
        status: 'DRAFT',
        idempotencyKey: `idem-1-${suffix}`,
      },
    });

    await expect(
      prisma.application.create({
        data: {
          userId,
          jobId,
          resumeId,
          resumeVersion: 1,
          status: 'PENDING_REVIEW',
          idempotencyKey: `idem-2-${suffix}`,
        },
      }),
    ).rejects.toSatisfy(
      (err: unknown) => err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002',
    );

    await prisma.application.update({
      where: { id: first.id },
      data: { status: 'CANCELLED' },
    });

    const replacement = await prisma.application.create({
      data: {
        userId,
        jobId,
        resumeId,
        resumeVersion: 1,
        status: 'DRAFT',
        idempotencyKey: `idem-3-${suffix}`,
      },
    });

    expect(replacement.status).toBe('DRAFT');
  });

  it('rejects duplicate jobs with the same userId, sourceId and externalId', async () => {
    await expect(
      prisma.job.create({
        data: {
          userId,
          sourceId,
          externalId: `ext-${suffix}`,
          url: `https://example.com/jobs/${suffix}-other`,
          title: 'Product Owner Pleno',
          company: 'Acme Tech',
          description: 'Duplicada',
          dedupFingerprint: 'b'.repeat(64),
        },
      }),
    ).rejects.toSatisfy(
      (err: unknown) => err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002',
    );
  });
});
