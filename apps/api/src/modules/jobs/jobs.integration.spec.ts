import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '@job-search/database';
import { AppModule } from '../../app.module';

describe('Jobs HTTP Integration', () => {
  let app: INestApplication;
  let baseUrl = '';
  const suffix = randomUUID().slice(0, 8);
  const emailA = `jobs-a-${suffix}@test.local`;
  const emailB = `jobs-b-${suffix}@test.local`;
  let userAId = '';
  let userBId = '';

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
    const port = typeof address === 'object' && address ? address.port : 3096;
    baseUrl = `http://127.0.0.1:${port}`;
  });

  afterAll(async () => {
    const ids = [userAId, userBId].filter(Boolean);
    if (ids.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: ids } } });
    }
    if (app) {
      await app.close();
    }
    await prisma.$disconnect();
  });

  it('ingests manual URLs, deduplicates same URL and cross-source, updates status, and enforces isolation', async () => {
    const regA = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'Jobs A',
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
        name: 'Jobs B',
        email: emailB,
        password: 'PasswordB123!',
        acceptLgpdConsent: true,
        acceptAiDisclosure: true,
      }),
    });
    userBId = ((await regB.json()) as { user: { id: string } }).user.id;
    const cookieB = (regB.headers.get('set-cookie') ?? '').split(';')[0];

    const sourcesRes = await fetch(`${baseUrl}/search/sources`, {
      headers: { cookie: cookieA },
    });
    const sources = (await sourcesRes.json()) as Array<{ id: string; provider: string }>;
    const linkedin = sources.find((s) => s.provider === 'LINKEDIN')!;
    const gupy = sources.find((s) => s.provider === 'GUPY')!;

    // 1. Ingest manual LinkedIn URL
    const ingest1 = await fetch(`${baseUrl}/jobs/ingest`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: cookieA },
      body: JSON.stringify({
        sourceId: linkedin.id,
        url: `https://linkedin.com/jobs/view/${suffix}`,
        title: 'Product Owner Pleno',
        company: 'Empresa Exemplo S.A.',
        description: 'Vaga remota para Product Owner com Scrum e discovery.',
        modality: 'REMOTE',
        contractType: 'CLT',
        seniority: 'PLENO',
      }),
    });
    expect(ingest1.status).toBe(201);
    const body1 = (await ingest1.json()) as {
      created: boolean;
      duplicate: boolean;
      job: { id: string };
    };
    expect(body1.created).toBe(true);
    expect(body1.duplicate).toBe(false);

    // 2. Duplicate same URL -> created: false, duplicate: true
    const ingestDupUrl = await fetch(`${baseUrl}/jobs/ingest`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: cookieA },
      body: JSON.stringify({
        sourceId: linkedin.id,
        url: `https://linkedin.com/jobs/view/${suffix}`,
        title: 'Product Owner Pleno',
        company: 'Empresa Exemplo S.A.',
        description: 'Vaga remota para Product Owner com Scrum e discovery.',
        modality: 'REMOTE',
      }),
    });
    expect(((await ingestDupUrl.json()) as { duplicate: boolean }).duplicate).toBe(true);

    // 3. Cross-source duplicate -> linked via duplicateOfJobId
    const ingestCross = await fetch(`${baseUrl}/jobs/ingest`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: cookieA },
      body: JSON.stringify({
        sourceId: gupy.id,
        url: `https://empresa.gupy.io/jobs/${suffix}`,
        title: 'Product Owner Pleno',
        company: 'Empresa Exemplo SA',
        description: 'Mesma vaga na Gupy.',
        modality: 'REMOTE',
      }),
    });
    const bodyCross = (await ingestCross.json()) as {
      created: boolean;
      job: { duplicateOfJobId: string | null };
    };
    expect(bodyCross.created).toBe(true);
    expect(bodyCross.job.duplicateOfJobId).toBe(body1.job.id);

    // 4. List excludes duplicates by default
    const listRes = await fetch(`${baseUrl}/jobs`, {
      headers: { cookie: cookieA },
    });
    const listBody = (await listRes.json()) as { items: Array<{ id: string }>; total: number };
    expect(listBody.total).toBe(1);
    expect(listBody.items[0].id).toBe(body1.job.id);

    // 5. Update status to EXPIRED and verify User B isolation
    const statusRes = await fetch(`${baseUrl}/jobs/${body1.job.id}/status`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie: cookieA },
      body: JSON.stringify({ status: 'EXPIRED' }),
    });
    expect(statusRes.status).toBe(200);
    expect(((await statusRes.json()) as { status: string }).status).toBe('EXPIRED');

    const crossGet = await fetch(`${baseUrl}/jobs/${body1.job.id}`, {
      headers: { cookie: cookieB },
    });
    expect(crossGet.status).toBe(404);

    // 6. Email alert ingestion parses LinkedIn + Indeed links, assigns sources, and deduplicates
    const emailPayload = {
      subject: 'Alertas: Product Owner',
      html: `
        <a href="https://www.linkedin.com/comm/jobs/view/999000${suffix.slice(0, 4).replace(/[^0-9]/g, '1')}/?trk=eml">Product Owner - Nubank • Remoto</a>
        <a href="https://br.indeed.com/rc/clk?jk=jk${suffix}">Business Analyst CLT - Itaú</a>
      `,
    };
    const emailRes1 = await fetch(`${baseUrl}/jobs/ingest-email`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: cookieA },
      body: JSON.stringify(emailPayload),
    });
    expect(emailRes1.status).toBe(200);
    const emailBody1 = (await emailRes1.json()) as {
      parsedCount: number;
      createdCount: number;
      duplicateCount: number;
      providers: string[];
    };
    expect(emailBody1.parsedCount).toBe(2);
    expect(emailBody1.createdCount).toBe(2);
    expect(emailBody1.providers).toEqual(
      expect.arrayContaining(['LINKEDIN', 'INDEED']),
    );

    const emailRes2 = await fetch(`${baseUrl}/jobs/ingest-email`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: cookieA },
      body: JSON.stringify(emailPayload),
    });
    expect(emailRes2.status).toBe(200);
    const emailBody2 = (await emailRes2.json()) as {
      createdCount: number;
      duplicateCount: number;
    };
    expect(emailBody2.createdCount).toBe(0);
    expect(emailBody2.duplicateCount).toBe(2);
  });
});
