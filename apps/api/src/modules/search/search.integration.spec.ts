import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '@job-search/database';
import { AppModule } from '../../app.module';
import { SearchQueueService } from './search-queue.service';

describe('Search Config and Sources HTTP Integration', () => {
  let app: INestApplication;
  let baseUrl = '';
  const suffix = randomUUID().slice(0, 8);
  const emailA = `search-a-${suffix}@test.local`;
  const emailB = `search-b-${suffix}@test.local`;
  let userAId = '';
  let userBId = '';
  const createdBullJobIds: string[] = [];

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = 'integration-test-secret';

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    await app.listen(0);
    const address = app.getHttpServer().address();
    const port = typeof address === 'object' && address ? address.port : 3097;
    baseUrl = `http://127.0.0.1:${port}`;
  });

  afterAll(async () => {
    const queueService = app?.get(SearchQueueService);
    if (queueService) {
      for (const jobId of createdBullJobIds) {
        await queueService.removeJob(jobId).catch(() => undefined);
      }
    }

    const ids = [userAId, userBId].filter(Boolean);
    if (ids.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: ids } } });
    }
    if (app) {
      await app.close();
    }
    await prisma.$disconnect();
  });

  it('manages search configs, sources, pause/resume/activate, BullMQ manual trigger, RN015, and user isolation', async () => {
    // Register User A & User B
    const regA = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'Search User A',
        email: emailA,
        password: 'PasswordA123!',
        acceptLgpdConsent: true,
        acceptAiDisclosure: true,
      }),
    });
    userAId = ((await regA.json()) as { user: { id: string } }).user.id;
    const cookieA = (regA.headers.get('set-cookie') ?? '').split(';')[0];

    const regB = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'Search User B',
        email: emailB,
        password: 'PasswordB123!',
        acceptLgpdConsent: true,
        acceptAiDisclosure: true,
      }),
    });
    userBId = ((await regB.json()) as { user: { id: string } }).user.id;
    const cookieB = (regB.headers.get('set-cookie') ?? '').split(';')[0];

    // 1. Default config and 6 sources exist
    const listConfigsRes = await fetch(`${baseUrl}/search/configs`, {
      headers: { cookie: cookieA },
    });
    expect(listConfigsRes.status).toBe(200);
    const configs = (await listConfigsRes.json()) as Array<{
      id: string;
      minCompatibilityScore: number;
      intervalMinutes: number;
    }>;
    expect(configs).toHaveLength(1);
    expect(configs[0].minCompatibilityScore).toBe(75);
    expect(configs[0].intervalMinutes).toBe(120);

    const listSourcesRes = await fetch(`${baseUrl}/search/sources`, {
      headers: { cookie: cookieA },
    });
    expect(listSourcesRes.status).toBe(200);
    const sources = (await listSourcesRes.json()) as Array<{
      id: string;
      provider: string;
    }>;
    expect(sources).toHaveLength(6);

    // 2. Create custom search config, reject invalid partial salary update, pause/resume, deactivate/activate
    const createRes = await fetch(`${baseUrl}/search/configs`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: cookieA },
      body: JSON.stringify({
        name: 'BA Pleno Remoto',
        roles: ['Business Analyst', 'Product Owner'],
        keywords: ['BPMN', 'SQL'],
        seniorities: ['JUNIOR', 'PLENO'],
        modalities: ['REMOTE'],
        contractTypes: ['CLT', 'PJ'],
        salaryMin: 6353,
        salaryMax: 8453,
        minCompatibilityScore: 75,
        intervalMinutes: 120,
      }),
    });
    expect(createRes.status).toBe(201);
    const createdCfg = (await createRes.json()) as { id: string };

    const badPatch = await fetch(`${baseUrl}/search/configs/${createdCfg.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie: cookieA },
      body: JSON.stringify({ salaryMin: 10000 }),
    });
    expect(badPatch.status).toBe(400);

    const pauseRes = await fetch(`${baseUrl}/search/configs/${createdCfg.id}/pause`, {
      method: 'POST',
      headers: { cookie: cookieA },
    });
    expect(pauseRes.status).toBe(200);
    expect(((await pauseRes.json()) as { isPaused: boolean; nextRunAt: null }).isPaused).toBe(true);

    const resumeRes = await fetch(`${baseUrl}/search/configs/${createdCfg.id}/resume`, {
      method: 'POST',
      headers: { cookie: cookieA },
    });
    expect(resumeRes.status).toBe(200);
    expect(((await resumeRes.json()) as { isPaused: boolean; nextRunAt: string }).isPaused).toBe(false);

    const deactivateRes = await fetch(
      `${baseUrl}/search/configs/${createdCfg.id}/deactivate`,
      { method: 'POST', headers: { cookie: cookieA } },
    );
    expect(deactivateRes.status).toBe(200);
    expect(((await deactivateRes.json()) as { isActive: boolean }).isActive).toBe(false);

    const activateRes = await fetch(
      `${baseUrl}/search/configs/${createdCfg.id}/activate`,
      { method: 'POST', headers: { cookie: cookieA } },
    );
    expect(activateRes.status).toBe(200);
    expect(((await activateRes.json()) as { isActive: boolean }).isActive).toBe(true);

    // 3. Configure CAREER_SITE boards/RSS, reject API applyMode on CAREER_SITE and LinkedIn
    const careerSite = sources.find((s) => s.provider === 'CAREER_SITE')!;
    const linkedin = sources.find((s) => s.provider === 'LINKEDIN')!;

    const patchCs = await fetch(`${baseUrl}/search/sources/${careerSite.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie: cookieA },
      body: JSON.stringify({
        isEnabled: true,
        configJson: {
          greenhouseBoards: ['nubank'],
          rssFeeds: ['https://example.com/vagas.rss'],
        },
      }),
    });
    expect(patchCs.status).toBe(200);

    const badCsApi = await fetch(`${baseUrl}/search/sources/${careerSite.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie: cookieA },
      body: JSON.stringify({ applyMode: 'API' }),
    });
    expect(badCsApi.status).toBe(400);

    const badLinkedin = await fetch(`${baseUrl}/search/sources/${linkedin.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie: cookieA },
      body: JSON.stringify({ applyMode: 'API' }),
    });
    expect(badLinkedin.status).toBe(400);

    // 4. RN015: global automation pause blocks manual search (409)
    await prisma.automationConfig.update({
      where: { userId: userAId },
      data: { isPaused: true },
    });
    const pausedRunRes = await fetch(`${baseUrl}/search/configs/${createdCfg.id}/run`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: cookieA },
      body: JSON.stringify({}),
    });
    expect(pausedRunRes.status).toBe(409);
    await prisma.automationConfig.update({
      where: { userId: userAId },
      data: { isPaused: false },
    });

    // 5. Selecting only searchAvailable=false source returns 400
    await fetch(`${baseUrl}/search/sources/${linkedin.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie: cookieA },
      body: JSON.stringify({ isEnabled: true }),
    });
    const nonSearchableRun = await fetch(
      `${baseUrl}/search/configs/${createdCfg.id}/run`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie: cookieA },
        body: JSON.stringify({ sourceIds: [linkedin.id] }),
      },
    );
    expect(nonSearchableRun.status).toBe(400);

    // 6. Trigger manual search with duplicate sourceIds succeeds and blocks double-click (409)
    const runRes = await fetch(`${baseUrl}/search/configs/${createdCfg.id}/run`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: cookieA },
      body: JSON.stringify({ sourceIds: [careerSite.id, careerSite.id] }),
    });
    expect(runRes.status).toBe(202);
    const runBody = (await runRes.json()) as {
      status: string;
      jobId: string;
      queue: string;
    };
    expect(runBody.status).toBe('ENQUEUED');
    expect(runBody.queue).toBe('job-search');
    expect(runBody.jobId).toBeTruthy();
    createdBullJobIds.push(runBody.jobId);

    const doubleClickRes = await fetch(
      `${baseUrl}/search/configs/${createdCfg.id}/run`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', cookie: cookieA },
        body: JSON.stringify({}),
      },
    );
    expect(doubleClickRes.status).toBe(409);

    // 7. User B isolation across GET, PATCH, pause, run, and sources
    const [crossGet, crossPatch, crossPause, crossRun, crossSource] =
      await Promise.all([
        fetch(`${baseUrl}/search/configs/${createdCfg.id}`, {
          headers: { cookie: cookieB },
        }),
        fetch(`${baseUrl}/search/configs/${createdCfg.id}`, {
          method: 'PATCH',
          headers: { 'content-type': 'application/json', cookie: cookieB },
          body: JSON.stringify({ name: 'Hijack' }),
        }),
        fetch(`${baseUrl}/search/configs/${createdCfg.id}/pause`, {
          method: 'POST',
          headers: { cookie: cookieB },
        }),
        fetch(`${baseUrl}/search/configs/${createdCfg.id}/run`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', cookie: cookieB },
          body: JSON.stringify({}),
        }),
        fetch(`${baseUrl}/search/sources/${careerSite.id}`, {
          method: 'PATCH',
          headers: { 'content-type': 'application/json', cookie: cookieB },
          body: JSON.stringify({ isEnabled: false }),
        }),
      ]);

    expect(crossGet.status).toBe(404);
    expect(crossPatch.status).toBe(404);
    expect(crossPause.status).toBe(404);
    expect(crossRun.status).toBe(404);
    expect(crossSource.status).toBe(404);
  });
});
