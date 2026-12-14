import AdmZip from 'adm-zip';
import type { GoogleGenAI } from '@google/genai';
import { describe, expect, it, vi } from 'vitest';
import {
  GeminiResumeParser,
  ResumeParseValidationError,
  extractBasicPdfText,
  redactSensitivePii,
} from './index';

function buildMinimalPdf(text: string): Buffer {
  const escaped = text.replace(/([()\\])/g, '\\$1');
  const streamBody = `BT /F1 12 Tf 72 720 Td (${escaped}) Tj ET`;
  const pdf = `%PDF-1.4\n1 0 obj << /Length ${streamBody.length} >>\nstream\n${streamBody}\nendstream\nendobj\n%%EOF`;
  return Buffer.from(pdf, 'latin1');
}

function buildMinimalDocx(text: string): Buffer {
  const zip = new AdmZip();
  zip.addFile(
    '[Content_Types].xml',
    Buffer.from(
      '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>',
    ),
  );
  zip.addFile(
    'word/document.xml',
    Buffer.from(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:body></w:document>`,
    ),
  );
  return zip.toBuffer();
}

describe('GeminiResumeParser and extractors', () => {
  it('masks CPF and RG patterns before sending to AI', () => {
    const masked = redactSensitivePii(
      'Nome: Teste | CPF: 123.456.789-00 | RG: 12.345.678-9',
    );
    expect(masked).not.toContain('123.456.789-00');
    expect(masked).not.toContain('12.345.678-9');
    expect(masked).toContain('[CPF_REDACTED]');
    expect(masked).toContain('[RG_REDACTED]');
  });

  it('extracts text from minimal PDF and sends PDF inlineData multimodally to Gemini', async () => {
    const pdfBuffer = buildMinimalPdf('Product Owner Pleno - Scrum');
    expect(extractBasicPdfText(pdfBuffer)).toContain('Product Owner Pleno - Scrum');

    const generateContent = vi.fn().mockResolvedValue({
      text: JSON.stringify({
        headline: 'Product Owner Pleno',
        summary: null,
        location: 'Brasil',
        experiences: [
          {
            company: 'Empresa Exemplo',
            role: 'Product Owner',
            startDate: '2022-01',
            endDate: null,
            isCurrent: true,
            description: 'Gestão de backlog',
          },
        ],
        skills: [{ name: 'Scrum', category: 'TECHNICAL', level: null }],
        education: [],
        certifications: [],
        languages: [{ name: 'Português', level: 'Nativo' }],
        preferences: {
          desiredRoles: ['Product Owner'],
          seniorityHints: ['PLENO'],
          workModalities: ['REMOTE'],
          contractTypes: ['CLT'],
        },
      }),
    });

    const parser = new GeminiResumeParser({
      client: { models: { generateContent } } as unknown as GoogleGenAI,
      model: 'gemini-3.5-flash-lite',
    });

    const result = await parser.parseFile({
      buffer: pdfBuffer,
      mimeType: 'application/pdf',
      originalFileName: 'curriculo.pdf',
    });

    expect(result.parsed.headline).toBe('Product Owner Pleno');
    expect(result.parsed.summary).toBeNull();
    expect(result.parsed.education).toEqual([]);
    expect(result.parsed.certifications).toEqual([]);
    expect(generateContent).toHaveBeenCalledTimes(1);
    const callArg = generateContent.mock.calls[0][0];
    expect(callArg.contents[0].parts[0].inlineData.mimeType).toBe('application/pdf');
  });

  it('extracts text from valid DOCX and keeps missing fields null/empty', async () => {
    const docxBuffer = buildMinimalDocx('Analista de Requisitos CPF 111.222.333-44');

    const generateContent = vi.fn().mockResolvedValue({
      text: JSON.stringify({
        headline: 'Analista de Requisitos',
        experiences: [],
        skills: [],
        education: [],
        certifications: [],
        languages: [],
      }),
    });

    const parser = new GeminiResumeParser({
      client: { models: { generateContent } } as unknown as GoogleGenAI,
    });

    const result = await parser.parseFile({
      buffer: docxBuffer,
      mimeType:
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      originalFileName: 'curriculo.docx',
    });

    expect(result.rawText).toContain('Analista de Requisitos');
    expect(result.rawText).not.toContain('111.222.333-44');
    expect(result.parsed.summary).toBeNull();
    expect(result.parsed.experiences).toEqual([]);
  });

  it('throws ResumeParseValidationError when Gemini returns invalid JSON', async () => {
    const pdfBuffer = buildMinimalPdf('Curriculo');
    const generateContent = vi.fn().mockResolvedValue({
      text: 'NOT_JSON{{{',
    });

    const parser = new GeminiResumeParser({
      client: { models: { generateContent } } as unknown as GoogleGenAI,
    });

    await expect(
      parser.parseFile({
        buffer: pdfBuffer,
        mimeType: 'application/pdf',
        originalFileName: 'cv.pdf',
      }),
    ).rejects.toThrow(ResumeParseValidationError);
  });

  it('rejects unsafe credentialUrl protocols like javascript: via schema validation', async () => {
    const pdfBuffer = buildMinimalPdf('Curriculo');
    const generateContent = vi.fn().mockResolvedValue({
      text: JSON.stringify({
        certifications: [
          {
            name: 'Cert',
            issuer: 'Org',
            credentialUrl: 'javascript:alert(1)',
          },
        ],
      }),
    });

    const parser = new GeminiResumeParser({
      client: { models: { generateContent } } as unknown as GoogleGenAI,
    });

    await expect(
      parser.parseFile({
        buffer: pdfBuffer,
        mimeType: 'application/pdf',
        originalFileName: 'cv.pdf',
      }),
    ).rejects.toThrow(ResumeParseValidationError);
  });
});
