import type { GoogleGenAI } from '@google/genai';
import { createGeminiClient, parseGeminiConfig } from './config';
import {
  jobAnalysisOutputSchema,
  type JobAnalysisOutput,
} from './contracts';
import { classifyScore, computeAppliedWeights } from './scoring';

export const JOB_ANALYSIS_PROMPT_VERSION = 'v1.0.0';

export class JobAnalysisValidationError extends Error {
  constructor(message: string, public readonly causeDetail?: unknown) {
    super(message);
    this.name = 'JobAnalysisValidationError';
  }
}

export interface JobAnalysisResult {
  output: JobAnalysisOutput;
  model: string;
  promptVersion: string;
  tokensUsed: number;
}

export class GeminiJobAnalyzer {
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

  async analyzeJob(input: {
    profile: unknown;
    job: {
      title: string;
      company: string;
      description: string;
      modality?: string | null;
      contractType?: string | null;
      seniority?: string | null;
      location?: string | null;
      salaryMin?: number | null;
      salaryMax?: number | null;
      salaryDisclosed: boolean;
    };
    resumeVersion: number;
  }): Promise<JobAnalysisResult> {
    const appliedWeights = computeAppliedWeights({
      salaryDisclosed: input.job.salaryDisclosed,
      seniorityDisclosed: Boolean(input.job.seniority),
      modalityDisclosed: Boolean(input.job.modality || input.job.location),
    });

    const prompt = `Você é um avaliador técnico de compatibilidade entre currículo e vaga de emprego.
REGRAS OBRIGATÓRIAS:
1. Baseie-se EXCLUSIVAMENTE nos fatos declarados no perfil do candidato (versão ${input.resumeVersion} do currículo) e na descrição da vaga.
2. NUNCA invente experiências, certificações, resultados ou qualificações ausentes (RN012).
3. Use exatamente estes pesos proporcionais já ajustados para critérios ausentes: ${JSON.stringify(appliedWeights)}.
4. Classificação: 85-100 = "HIGH", 75-84 = "INTERMEDIATE", <75 = "LOW".
5. Se houver qualquer requisito obrigatório NÃO atendido, defina "mandatoryRequirementsMet": false, liste-os em "missingMandatoryRequirements" e NÃO use recommendation = "RECOMMEND".
6. Responda EXCLUSIVAMENTE com JSON válido no formato:
{
  "score": number (0..100 inteiro),
  "classification": "HIGH" | "INTERMEDIATE" | "LOW",
  "salaryDisclosed": boolean,
  "appliedWeights": { "experience": number, "skills": number, "seniority": number, "education": number, "modalityLocation": number, "compensation": number },
  "strengths": string[],
  "gaps": string[],
  "missingMandatoryRequirements": string[],
  "mandatoryRequirementsMet": boolean,
  "recommendation": "RECOMMEND" | "REVIEW" | "SKIP",
  "explanation": string
}

PERFIL DO CANDIDATO:
${JSON.stringify(input.profile)}

VAGA:
${JSON.stringify(input.job)}`;

    const response = await this.client.models.generateContent({
      model: this.model,
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      config: {
        responseMimeType: 'application/json',
        temperature: 0,
      },
    });

    const responseText = response.text?.trim();
    if (!responseText) {
      throw new JobAnalysisValidationError('Gemini retornou análise vazia');
    }

    let rawJson: unknown;
    try {
      rawJson = JSON.parse(responseText);
    } catch (error) {
      throw new JobAnalysisValidationError(
        'Resposta da análise Gemini não é um JSON válido',
        error,
      );
    }

    const validated = jobAnalysisOutputSchema.safeParse(rawJson);
    if (!validated.success) {
      throw new JobAnalysisValidationError(
        'JSON de análise do Gemini não atende ao schema esperado',
        validated.error.issues,
      );
    }

    const normalizedScore = Math.round(validated.data.score);
    const normalizedOutput: JobAnalysisOutput = {
      ...validated.data,
      score: normalizedScore,
      classification: classifyScore(normalizedScore),
      salaryDisclosed: input.job.salaryDisclosed,
      appliedWeights,
      recommendation:
        !validated.data.mandatoryRequirementsMet &&
        validated.data.recommendation === 'RECOMMEND'
          ? 'REVIEW'
          : validated.data.recommendation,
    };

    const tokensUsed =
      (response as { usageMetadata?: { totalTokenCount?: number } })
        .usageMetadata?.totalTokenCount ?? 0;

    return {
      output: normalizedOutput,
      model: this.model,
      promptVersion: JOB_ANALYSIS_PROMPT_VERSION,
      tokensUsed,
    };
  }
}
