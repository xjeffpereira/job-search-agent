import type { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { createGeminiClient, parseGeminiConfig } from './config';

export class ApplicationDraftValidationError extends Error {
  constructor(message: string, public readonly causeDetail?: unknown) {
    super(message);
    this.name = 'ApplicationDraftValidationError';
  }
}

const draftOutputSchema = z.object({
  coverLetter: z.string().trim().min(1),
  responses: z.array(
    z.object({
      key: z.string().min(1),
      answerText: z.string().nullable(),
    }),
  ),
});

export class GeminiApplicationWriter {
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

  async draftApplication(input: {
    profile: unknown;
    job: { title: string; company: string; description: string };
    questions: Array<{ key: string; label: string; required: boolean }>;
  }): Promise<{
    coverLetter: string;
    responses: Array<{ key: string; answerText: string | null }>;
    missingFields: string[];
  }> {
    const prompt = `Você prepara candidaturas em português do Brasil.
REGRAS ESTRITAS (RN012):
1. Use EXCLUSIVAMENTE fatos presentes no perfil confirmado.
2. NUNCA invente experiências, certificações, salários ou qualificações.
3. Para qualquer pergunta que não possa ser respondida com segurança a partir do perfil, retorne "answerText": null.
4. Responda EXCLUSIVAMENTE em JSON:
{
  "coverLetter": string,
  "responses": [{ "key": string, "answerText": string | null }]
}

PERFIL:
${JSON.stringify(input.profile)}

VAGA:
${JSON.stringify(input.job)}

PERGUNTAS:
${JSON.stringify(input.questions)}`;

    const response = await this.client.models.generateContent({
      model: this.model,
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      config: {
        responseMimeType: 'application/json',
        temperature: 0.2,
      },
    });

    const text = response.text?.trim();
    if (!text) {
      throw new ApplicationDraftValidationError(
        'Gemini retornou rascunho de candidatura vazio',
      );
    }

    let rawJson: unknown;
    try {
      rawJson = JSON.parse(text);
    } catch (error) {
      throw new ApplicationDraftValidationError(
        'Rascunho de candidatura do Gemini não é JSON válido',
        error,
      );
    }

    const validated = draftOutputSchema.safeParse(rawJson);
    if (!validated.success) {
      throw new ApplicationDraftValidationError(
        'Rascunho do Gemini não atende ao schema esperado',
        validated.error.issues,
      );
    }
    const parsed = validated.data;
    const missingFields = input.questions
      .filter((q) => {
        if (!q.required) {
          return false;
        }
        const match = parsed.responses.find((r) => r.key === q.key);
        return !match || !match.answerText || !match.answerText.trim();
      })
      .map((q) => q.key);

    return {
      coverLetter: parsed.coverLetter,
      responses: parsed.responses,
      missingFields,
    };
  }
}
