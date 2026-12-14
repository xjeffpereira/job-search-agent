import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { GeminiJobAnalyzer } from '@job-search/ai';
import { prisma } from '@job-search/database';
import { AppModule } from '../../app.module';
import { JOB_ANALYZER_PROVIDER } from './analysis.service';

describe('Analysis HTTP Integration', () => {
  let app: INestApplication;
  let baseUrl = '';
  const suffix = randomUUID().slice(0, 8);
  const emailA = `ana-a-${suffix}@test.local`;
  const emailB = `ana-b-${suffix}@test.local`;
  let userAId = '';
  let userBId = '';

  const mockAnalyzer = {
    analyzeJob: vi.fn(async ({ resumeVersion }) => ({
      model: 'gemini-2.5-flash',
      promptVersion: 'v1.0.0',
      tokensUsed: 410,
      output: {
        score: 89,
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
        strengths: ['Experiência com Product Owner e Scrum'],
        gaps: [],
        missingMandatoryRequirements: [],
        mandatoryRequirementsMet: true,
        recommendation: 'RECOMMEND',
        explanation: `Compatível com currículo v${resumeVersion}.`,
      },
    })),
  } as unknown as GeminiJobAnalyzer;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = 'integration-test-secret';

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(JOB_ANALYZER_PROVIDER)
      .useValue(mockAnalyzer)
      .compile();

    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    await app.listen(0);
    const address = app.getHttpServer().address();
    const port = typeof address === 'object' && address ? address.port : 3095;
    baseUrl = `http://127.0.0.1:${port}`;
  });

  afterAll(async () => {
    const ids = [userAId, userBId].filter(Boolean);
    if (ids.length > 0) {
      await prisma.jobAnalysis.deleteMany({ where: { job: { userId: { in: ids } } } });
      await prisma.job.deleteMany({ where: { userId: { in: ids } } });
      await prisma.user.deleteMany({ where: { id: { in: ids } } });
    }
    if (app) {
      await app.close();
    }
    await prisma.$disconnect();
  });

  it('analyzes a job linked to active resume version, persists score/model, and enforces user isolation', async () => {
    const regA = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'Analysis A',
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
        name: 'Analysis B',
        email: emailB,
        password: 'PasswordB123!',
        acceptLgpdConsent: true,
        acceptAiDisclosure: true,
      }),
    });
    userBId = ((await regB.json()) as { user: { id: string } }).user.id;
    const cookieB = (regB.headers.get('set-cookie') ?? '').split(';')[0];

    // Create active resume v1 directly for User A
    const resume = await prisma.resume.create({
      data: {
        userId: userAId,
        version: 1,
        originalFileName: 'cv.pdf',
        mimeType: 'application/pdf',
        fileSizeBytes: 512,
        fileSha256: 'c'.repeat(64),
        storageKey: `${userAId}/test.pdf`,
        isActive: true,
        confirmedAt: new Date(),
      },
    });

    // Ingest a job
    const ingestRes = await fetch(`${baseUrl}/jobs/ingest`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: cookieA },
      body: JSON.stringify({
        url: `https://example.com/jobs/ana-${suffix}`,
        title: 'Product Owner Pleno',
        company: 'Acme Brasil',
        description: 'Vaga remota para Product Owner.',
        modality: 'REMOTE',
      }),
    });
    const jobId = ((await ingestRes.json()) as { job: { id: string } }).job.id;

    // Trigger analysis
    const anaRes = await fetch(`${baseUrl}/analysis/jobs/${jobId}`, {
      method: 'POST',
      headers: { cookie: cookieA },
    });
    expect(anaRes.status).toBe(200);
    const anaBody = (await anaRes.json()) as {
      status: string;
      analysis: {
        id: string;
        score: number;
        classification: string;
        resumeId: string;
        resumeVersion: number;
        model: string;
      };
    };
    expect(anaBody.status).toBe('ANALYZED');
    expect(anaBody.analysis.score).toBe(89);
    expect(anaBody.analysis.classification).toBe('HIGH');
    expect(anaBody.analysis.resumeId).toBe(resume.id);
    expect(anaBody.analysis.resumeVersion).toBe(1);
    expect(anaBody.analysis.model).toBe('gemini-2.5-flash');

    // User B cannot access User A analysis
    const crossGet = await fetch(`${baseUrl}/analysis/${anaBody.analysis.id}`, {
      headers: { cookie: cookieB },
    });
    expect(crossGet.status).toBe(404);
  });
});
