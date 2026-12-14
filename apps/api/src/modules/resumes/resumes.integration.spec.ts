import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AdmZip from 'adm-zip';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { ResumeParserService } from '@job-search/ai';
import { prisma } from '@job-search/database';
import { AppModule } from '../../app.module';
import { PrivateStorageService } from '../../common/storage/private-storage.service';
import { RESUME_PARSER_PROVIDER } from './resumes.service';

function makeMinimalPdf(text: string): Buffer {
  const body = `BT /F1 12 Tf 72 720 Td (${text}) Tj ET`;
  return Buffer.from(
    `%PDF-1.4\n1 0 obj << /Length ${body.length} >>\nstream\n${body}\nendstream\nendobj\n%%EOF`,
    'latin1',
  );
}

function makeMinimalDocx(text: string): Buffer {
  const zip = new AdmZip();
  zip.addFile(
    'word/document.xml',
    Buffer.from(
      `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:body></w:document>`,
    ),
  );
  return zip.toBuffer();
}

describe('Resumes HTTP Integration', () => {
  let app: INestApplication;
  let baseUrl = '';
  const tempStorageDir = mkdtempSync(join(tmpdir(), 'job-search-resumes-int-'));
  const suffix = randomUUID().slice(0, 8);
  const emailA = `res-a-${suffix}@test.local`;
  const emailB = `res-b-${suffix}@test.local`;
  let userAId = '';
  let userBId = '';

  const mockParser: ResumeParserService = {
    parseFile: vi.fn(async ({ originalFileName }) => ({
      rawText: `Extraído de ${originalFileName}`,
      model: 'gemini-2.5-flash',
      parsed: {
        headline: 'Product Owner Pleno',
        summary: null,
        location: 'Brasil',
        experiences: [
          {
            company: 'Tech Corp',
            role: 'Product Owner',
            startDate: '2023-02',
            endDate: null,
            isCurrent: true,
            description: 'Gestão de backlog e discovery',
          },
        ],
        skills: [
          { name: 'Scrum', category: 'TECHNICAL', level: null },
          { name: 'Comunicação', category: 'BEHAVIORAL', level: null },
        ],
        education: [],
        certifications: [],
        languages: [{ name: 'Português', level: 'Nativo' }],
        preferences: {
          desiredRoles: ['Product Owner'],
          seniorityHints: ['SENIOR'], // Should NEVER overwrite user's JUNIOR/PLENO
          workModalities: ['REMOTE'],
          contractTypes: ['CLT'],
        },
      },
    })),
  };

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = 'integration-test-secret';

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrivateStorageService)
      .useValue(new PrivateStorageService(tempStorageDir))
      .overrideProvider(RESUME_PARSER_PROVIDER)
      .useValue(mockParser)
      .compile();

    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    await app.listen(0);
    const address = app.getHttpServer().address();
    const port = typeof address === 'object' && address ? address.port : 3098;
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
    rmSync(tempStorageDir, { recursive: true, force: true });
    await prisma.$disconnect();
  });

  it('handles invalid uploads, PDF/DOCX versioning, manual edits, profile confirmation preserving RN012, signed downloads, and isolation', async () => {
    // Register Users A and B
    const regA = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'User A',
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
        name: 'User B',
        email: emailB,
        password: 'PasswordB123!',
        acceptLgpdConsent: true,
        acceptAiDisclosure: true,
      }),
    });
    userBId = ((await regB.json()) as { user: { id: string } }).user.id;
    const cookieB = (regB.headers.get('set-cookie') ?? '').split(';')[0];

    // 1. Reject invalid file (.txt) and spoofed PDF
    const txtForm = new FormData();
    txtForm.append('file', new Blob(['hello'], { type: 'text/plain' }), 'cv.txt');
    const txtRes = await fetch(`${baseUrl}/resumes/upload`, {
      method: 'POST',
      headers: { cookie: cookieA },
      body: txtForm,
    });
    expect(txtRes.status).toBe(400);

    const fakePdfForm = new FormData();
    fakePdfForm.append(
      'file',
      new Blob(['NOT_A_PDF'], { type: 'application/pdf' }),
      'fake.pdf',
    );
    const fakePdfRes = await fetch(`${baseUrl}/resumes/upload`, {
      method: 'POST',
      headers: { cookie: cookieA },
      body: fakePdfForm,
    });
    expect(fakePdfRes.status).toBe(400);

    // 2. Upload valid PDF (v1, incomplete curriculum)
    const pdfBuffer = makeMinimalPdf('Product Owner Pleno');
    const pdfForm = new FormData();
    pdfForm.append(
      'file',
      new Blob([new Uint8Array(pdfBuffer)], { type: 'application/pdf' }),
      'curriculo-v1.pdf',
    );
    const v1Res = await fetch(`${baseUrl}/resumes/upload`, {
      method: 'POST',
      headers: { cookie: cookieA },
      body: pdfForm,
    });
    expect(v1Res.status).toBe(201);
    const v1Body = (await v1Res.json()) as {
      resume: { id: string; version: number; isActive: boolean; parsedJson: { summary: null } };
      extractionStatus: string;
    };
    expect(v1Body.extractionStatus).toBe('EXTRACTED');
    expect(v1Body.resume.version).toBe(1);
    expect(v1Body.resume.isActive).toBe(true);
    expect(v1Body.resume.parsedJson.summary).toBeNull();

    // 3. Upload valid DOCX (v2) -> v2 becomes active, v1 remains preserved
    const docxBuffer = makeMinimalDocx('Product Owner - Experiência');
    const docxForm = new FormData();
    docxForm.append(
      'file',
      new Blob([new Uint8Array(docxBuffer)], {
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      }),
      'curriculo-v2.docx',
    );
    const v2Res = await fetch(`${baseUrl}/resumes/upload`, {
      method: 'POST',
      headers: { cookie: cookieA },
      body: docxForm,
    });
    expect(v2Res.status).toBe(201);
    const v2Body = (await v2Res.json()) as {
      resume: { id: string; version: number; isActive: boolean };
    };
    expect(v2Body.resume.version).toBe(2);
    expect(v2Body.resume.isActive).toBe(true);

    const listRes = await fetch(`${baseUrl}/resumes`, {
      headers: { cookie: cookieA },
    });
    const listBody = (await listRes.json()) as Array<{
      id: string;
      version: number;
      isActive: boolean;
    }>;
    expect(listBody).toHaveLength(2);
    expect(listBody[0].version).toBe(2);
    expect(listBody[0].isActive).toBe(true);
    expect(listBody[1].version).toBe(1);
    expect(listBody[1].isActive).toBe(false);

    // 4. Manual edit + confirmation preserves initial salary & seniority (RN012)
    const patchRes = await fetch(`${baseUrl}/resumes/${v2Body.resume.id}/extracted`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie: cookieA },
      body: JSON.stringify({
        parsedData: {
          headline: 'Product Owner Editado Manualmente',
          summary: 'Resumo confirmado pelo usuário',
          location: 'Brasil',
          experiences: [
            {
              company: 'Tech Corp',
              role: 'Product Owner',
              startDate: '2023-02',
              endDate: null,
              isCurrent: true,
              description: 'Gestão de backlog',
            },
          ],
          skills: [{ name: 'Scrum', category: 'TECHNICAL', level: 'Avançado' }],
          education: [
            {
              institution: 'Universidade Federal',
              degree: 'Bacharelado',
              fieldOfStudy: 'Sistemas de Informação',
              startDate: '2018',
              endDate: '2022',
            },
          ],
          certifications: [],
          languages: [{ name: 'Português', level: 'Nativo' }],
          preferences: {
            desiredRoles: ['Product Owner'],
            seniorityHints: ['SENIOR'],
            workModalities: ['REMOTE'],
            contractTypes: ['CLT'],
          },
        },
      }),
    });
    expect(patchRes.status).toBe(200);

    const confirmRes = await fetch(`${baseUrl}/resumes/${v2Body.resume.id}/confirm`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: cookieA },
      body: JSON.stringify({}),
    });
    expect(confirmRes.status).toBe(200);

    const profileRes = await fetch(`${baseUrl}/profiles/me`, {
      headers: { cookie: cookieA },
    });
    const profileBody = (await profileRes.json()) as {
      headline: string;
      salaryMin: number;
      salaryMax: number;
      seniorityLevels: string[];
      experiences: Array<{ company: string }>;
      skills: Array<{ name: string }>;
      education: Array<{ institution: string }>;
    };
    expect(profileBody.headline).toBe('Product Owner Editado Manualmente');
    expect(profileBody.salaryMin).toBe(6353);
    expect(profileBody.salaryMax).toBe(8453);
    expect(profileBody.seniorityLevels).toEqual(['JUNIOR', 'PLENO']);
    expect(profileBody.experiences[0].company).toBe('Tech Corp');
    expect(profileBody.skills[0].name).toBe('Scrum');
    expect(profileBody.education[0].institution).toBe('Universidade Federal');

    // 5. Signed download URL works without cookie and user B is isolated
    const urlRes = await fetch(`${baseUrl}/resumes/${v2Body.resume.id}/download-url`, {
      headers: { cookie: cookieA },
    });
    expect(urlRes.status).toBe(200);
    const { url } = (await urlRes.json()) as { url: string };

    const downloadRes = await fetch(`${baseUrl}${url}`);
    expect(downloadRes.status).toBe(200);
    expect(downloadRes.headers.get('cache-control')).toBe('private, no-store');
    expect(downloadRes.headers.get('x-content-type-options')).toBe('nosniff');
    const downloadedBytes = Buffer.from(await downloadRes.arrayBuffer());
    expect(downloadedBytes.equals(docxBuffer)).toBe(true);

    const crossUserGet = await fetch(`${baseUrl}/resumes/${v2Body.resume.id}`, {
      headers: { cookie: cookieB },
    });
    expect(crossUserGet.status).toBe(404);

    // 6. Soft-deleting active v2 promotes v1 back to active
    const delRes = await fetch(`${baseUrl}/resumes/${v2Body.resume.id}`, {
      method: 'DELETE',
      headers: { cookie: cookieA },
    });
    expect(delRes.status).toBe(204);

    const postDeleteList = await fetch(`${baseUrl}/resumes`, {
      headers: { cookie: cookieA },
    });
    const postDeleteBody = (await postDeleteList.json()) as Array<{
      id: string;
      version: number;
      isActive: boolean;
    }>;
    expect(postDeleteBody).toHaveLength(1);
    expect(postDeleteBody[0].id).toBe(v1Body.resume.id);
    expect(postDeleteBody[0].isActive).toBe(true);
  });
});
