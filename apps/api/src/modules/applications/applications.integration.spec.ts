import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import Redis from 'ioredis';
import type { GeminiApplicationWriter } from '@job-search/ai';
import { prisma } from '@job-search/database';
import { AppModule } from '../../app.module';
import { APPLICATION_WRITER_PROVIDER } from './applications.service';

describe('Applications HTTP Integration', () => {
  let app: INestApplication;
  let baseUrl = '';
  const suffix = randomUUID().slice(0, 8);
  const emailA = `app-a-${suffix}@test.local`;
  const emailB = `app-b-${suffix}@test.local`;
  let userAId = '';
  let userBId = '';

  const mockWriter = {
    draftApplication: vi.fn(async () => ({
      coverLetter: 'Carta de apresentação alinhada à vaga de Product Owner.',
      responses: [{ key: 'why_company', answerText: null }],
      missingFields: ['why_company'],
    })),
  } as unknown as GeminiApplicationWriter;

  beforeAll(async () => {
    const redis = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379');
    const keys = await redis.keys('ratelimit:*');
    if (keys.length > 0) {
      await redis.del(...keys);
    }
    await redis.quit();

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(APPLICATION_WRITER_PROVIDER)
      .useValue(mockWriter)
      .compile();

    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    await app.listen(0);
    const addr = app.getHttpServer().address();
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    const redis = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379');
    const keys = await redis.keys('ratelimit:*');
    if (keys.length > 0) {
      await redis.del(...keys);
    }
    await redis.quit();

    if (userAId) {
      await prisma.user.delete({ where: { id: userAId } }).catch(() => undefined);
    }
    if (userBId) {
      await prisma.user.delete({ where: { id: userBId } }).catch(() => undefined);
    }
    if (app) {
      await app.close();
    }
  });

  async function registerAndCookie(email: string) {
    const res = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'Candidate Test',
        email,
        password: 'StrongPassword123!',
        acceptLgpdConsent: true,
        acceptAiDisclosure: true,
      }),
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { user: { id: string } };
    const setCookie = res.headers.get('set-cookie') ?? '';
    return {
      userId: body.user.id,
      cookie: setCookie.split(';')[0] ?? '',
    };
  }

  it('prepares, blocks approval with missing fields (RN008), approves with immutable snapshot, prevents concurrent double approve, invalidates on edit (RN007), and enforces ownership', async () => {
    const userA = await registerAndCookie(emailA);
    const userB = await registerAndCookie(emailB);
    userAId = userA.userId;
    userBId = userB.userId;

    const resumeA = await prisma.resume.create({
      data: {
        userId: userAId,
        originalFileName: 'cv.pdf',
        mimeType: 'application/pdf',
        fileSizeBytes: 512,
        storageKey: `resumes/${userAId}/cv.pdf`,
        fileSha256: randomUUID().replace(/-/g, '') + randomUUID().replace(/-/g, ''),
        version: 1,
        isActive: true,
        confirmedAt: new Date(),
      },
    });

    const sourceA = await prisma.jobSource.findFirstOrThrow({
      where: { userId: userAId },
    });

    const jobA = await prisma.job.create({
      data: {
        userId: userAId,
        sourceId: sourceA.id,
        title: 'Product Owner',
        company: 'Acme Corp',
        url: `https://example.com/jobs/${suffix}`,
        description: 'Scrum, backlog e métricas de produto.',
        modality: 'REMOTE',
        dedupFingerprint: `fp-${suffix}`,
      },
    });

    // 1. Create application (DRAFT -> PENDING_REVIEW with missing required question)
    const createRes = await fetch(`${baseUrl}/applications`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        cookie: userA.cookie,
      },
      body: JSON.stringify({
        jobId: jobA.id,
        resumeId: resumeA.id,
        questions: [
          { key: 'why_company', label: 'Por que a Acme?', required: true },
        ],
      }),
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as {
      id: string;
      status: string;
      missingFields: string[];
      approvedContentHash: string | null;
    };
    expect(created.status).toBe('PENDING_REVIEW');
    expect(created.missingFields).toContain('why_company');
    expect(created.approvedContentHash).toBeNull();

    // 2. Duplicate active application blocked (RN001)
    const dupRes = await fetch(`${baseUrl}/applications`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        cookie: userA.cookie,
      },
      body: JSON.stringify({ jobId: jobA.id }),
    });
    expect(dupRes.status).toBe(409);

    // 3. Approve blocked while required field missing (RN008)
    const blockedApprove = await fetch(`${baseUrl}/applications/${created.id}/approve`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        cookie: userA.cookie,
      },
      body: JSON.stringify({ confirmReview: true }),
    });
    expect(blockedApprove.status).toBe(400);

    // 4. Fill required response via PATCH
    const patchRes = await fetch(`${baseUrl}/applications/${created.id}`, {
      method: 'PATCH',
      headers: {
        'content-type': 'application/json',
        cookie: userA.cookie,
      },
      body: JSON.stringify({
        responses: [
          {
            questionKey: 'why_company',
            answerText: 'Tenho experiência sólida em produtos B2B.',
          },
        ],
      }),
    });
    expect(patchRes.status).toBe(200);
    const patched = (await patchRes.json()) as { missingFields: string[] };
    expect(patched.missingFields).toEqual([]);

    // 5. Concurrent double approve: exactly one 200 and one 409
    const [app1, app2] = await Promise.all([
      fetch(`${baseUrl}/applications/${created.id}/approve`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          cookie: userA.cookie,
        },
        body: JSON.stringify({ confirmReview: true }),
      }),
      fetch(`${baseUrl}/applications/${created.id}/approve`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          cookie: userA.cookie,
        },
        body: JSON.stringify({ confirmReview: true }),
      }),
    ]);
    const statuses = [app1.status, app2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 409]);

    const approvedBody = (await (app1.status === 200 ? app1 : app2).json()) as {
      status: string;
      approvedContentHash: string | null;
      approvedSnapshot: Record<string, unknown> | null;
    };
    expect(approvedBody.status).toBe('APPROVED');
    expect(approvedBody.approvedContentHash).toMatch(/^[a-f0-9]{64}$/);
    expect(approvedBody.approvedSnapshot).not.toBeNull();

    // 6. User B cannot access User A's application
    const forbiddenGet = await fetch(`${baseUrl}/applications/${created.id}`, {
      headers: { cookie: userB.cookie },
    });
    expect(forbiddenGet.status).toBe(404);

    // 7. Editing after approval invalidates snapshot & hash (RN007)
    const editAfterApprove = await fetch(`${baseUrl}/applications/${created.id}`, {
      method: 'PATCH',
      headers: {
        'content-type': 'application/json',
        cookie: userA.cookie,
      },
      body: JSON.stringify({
        coverLetter: 'Texto revisado manualmente após aprovação.',
      }),
    });
    expect(editAfterApprove.status).toBe(200);
    const invalidated = (await editAfterApprove.json()) as {
      status: string;
      approvedContentHash: string | null;
      approvalInvalidatedAt: string | null;
      logs: Array<{ eventType: string }>;
    };
    expect(invalidated.status).toBe('PENDING_REVIEW');
    expect(invalidated.approvedContentHash).toBeNull();
    expect(invalidated.approvalInvalidatedAt).not.toBeNull();
    expect(invalidated.logs.some((l) => l.eventType === 'APPROVAL_INVALIDATED')).toBe(
      true,
    );

    // 8. Cancel application
    const cancelRes = await fetch(`${baseUrl}/applications/${created.id}/cancel`, {
      method: 'POST',
      headers: { cookie: userA.cookie },
    });
    expect(cancelRes.status).toBe(200);
    const cancelled = (await cancelRes.json()) as { status: string };
    expect(cancelled.status).toBe('CANCELLED');
  });
});
