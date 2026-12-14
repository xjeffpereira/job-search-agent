import type { GoogleGenAI } from '@google/genai';
import {
  parsedResumeSchema,
  type ParsedResume,
} from '@job-search/shared';
import { createGeminiClient, parseGeminiConfig } from './config';
import type { ResumeParseOutput, ResumeParserService } from './contracts';
import {
  extractBasicPdfText,
  extractDocxText,
  redactSensitivePii,
} from './text-extractors';

export class ResumeParseValidationError extends Error {
  constructor(message: string, public readonly causeDetail?: unknown) {
    super(message);
    this.name = 'ResumeParseValidationError';
  }
}

const RESUME_EXTRACTION_PROMPT = `Você é um extrator rigoroso de currículos.
REGRAS OBRIGATÓRIAS (RN012):
1. Extraia APENAS fatos explicitamente presentes no currículo fornecido.
2. NUNCA invente, deduza ou complete experiências, certificações, datas, empresas, formações ou habilidades ausentes.
3. Quando uma informação não existir no documento, retorne null (para campos opcionais) ou [] (para listas).
4. Responda EXCLUSIVAMENTE com JSON válido seguindo exatamente esta estrutura:
{
  "headline": string | null,
  "summary": string | null,
  "location": string | null,
  "experiences": [{ "company": string, "role": string, "startDate": string | null, "endDate": string | null, "isCurrent": boolean, "description": string | null }],
  "skills": [{ "name": string, "category": "TECHNICAL" | "BEHAVIORAL" | "LANGUAGE" | "TOOL", "level": string | null }],
  "education": [{ "institution": string, "degree": string | null, "fieldOfStudy": string | null, "startDate": string | null, "endDate": string | null }],
  "certifications": [{ "name": string, "issuer": string | null, "issuedAt": string | null, "expiresAt": string | null, "credentialUrl": string | null }],
  "languages": [{ "name": string, "level": string | null }],
  "preferences": {
    "desiredRoles": string[],
    "seniorityHints": ("JUNIOR" | "PLENO" | "SENIOR" | "SPECIALIST")[],
    "workModalities": ("REMOTE" | "HYBRID" | "ONSITE")[],
    "contractTypes": ("CLT" | "PJ" | "FREELANCE" | "OTHER")[]
  }
}`;

export class GeminiResumeParser implements ResumeParserService {
  private readonly client: GoogleGenAI;
  private readonly model: string;

  constructor(options?: { client?: GoogleGenAI; model?: string }) {
    if (options?.client) {
      this.client = options.client;
      this.model = options.model ?? process.env.GEMINI_MODEL ?? 'gemini-3.5-flash-lite';
    } else {
      const cfg = parseGeminiConfig();
      this.client = createGeminiClient(cfg);
      this.model = options?.model ?? cfg.model;
    }
  }

  async parseFile(input: {
    buffer: Buffer;
    mimeType: string;
    originalFileName: string;
  }): Promise<ResumeParseOutput> {
    const isPdf = input.mimeType === 'application/pdf';
    let rawText = '';

    if (isPdf) {
      rawText = extractBasicPdfText(input.buffer);
    } else {
      rawText = await extractDocxText(input.buffer);
    }

    const sanitizedText = redactSensitivePii(rawText);

    const contents = isPdf
      ? [
          {
            role: 'user',
            parts: [
              {
                inlineData: {
                  mimeType: 'application/pdf',
                  data: input.buffer.toString('base64'),
                },
              },
              { text: RESUME_EXTRACTION_PROMPT },
            ],
          },
        ]
      : [
          {
            role: 'user',
            parts: [
              {
                text: `${RESUME_EXTRACTION_PROMPT}\n\nCONTEÚDO DO CURRÍCULO (${input.originalFileName}):\n${sanitizedText}`,
              },
            ],
          },
        ];

    const response = await this.client.models.generateContent({
      model: this.model,
      contents,
      config: {
        responseMimeType: 'application/json',
        temperature: 0,
      },
    });

    const responseText = response.text?.trim();
    if (!responseText) {
      throw new ResumeParseValidationError('Gemini retornou resposta vazia');
    }

    let rawJson: unknown;
    try {
      rawJson = JSON.parse(responseText);
    } catch (error) {
      throw new ResumeParseValidationError(
        'Resposta do Gemini não é um JSON válido',
        error,
      );
    }

    const validated = parsedResumeSchema.safeParse(rawJson);
    if (!validated.success) {
      throw new ResumeParseValidationError(
        'JSON do Gemini não atende ao schema de currículo',
        validated.error.issues,
      );
    }

    const parsed: ParsedResume = validated.data;
    return {
      parsed,
      rawText: sanitizedText,
      model: this.model,
    };
  }
}
