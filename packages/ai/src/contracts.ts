import type { ParsedResume } from '@job-search/shared';
import { z } from 'zod';

export const jobAnalysisOutputSchema = z.object({
  score: z.number().min(0).max(100),
  classification: z.enum(['HIGH', 'INTERMEDIATE', 'LOW']),
  salaryDisclosed: z.boolean(),
  appliedWeights: z.object({
    experience: z.number().min(0).max(100),
    skills: z.number().min(0).max(100),
    seniority: z.number().min(0).max(100),
    education: z.number().min(0).max(100),
    modalityLocation: z.number().min(0).max(100),
    compensation: z.number().min(0).max(100),
  }),
  strengths: z.array(z.string()),
  gaps: z.array(z.string()),
  missingMandatoryRequirements: z.array(z.string()),
  mandatoryRequirementsMet: z.boolean(),
  recommendation: z.enum(['RECOMMEND', 'REVIEW', 'SKIP']),
  explanation: z.string().min(1),
});

export type JobAnalysisOutput = z.infer<typeof jobAnalysisOutputSchema>;

export interface ResumeParseOutput {
  parsed: ParsedResume;
  rawText: string;
  model: string;
}

export interface ResumeParserService {
  parseFile(input: {
    buffer: Buffer;
    mimeType: string;
    originalFileName: string;
  }): Promise<ResumeParseOutput>;
}

export interface JobAnalyzerService {
  analyzeJob(input: {
    profile: unknown;
    job: unknown;
    resumeVersion: number;
  }): Promise<JobAnalysisOutput>;
}

export interface ApplicationWriterService {
  draftApplication(input: {
    profile: unknown;
    job: unknown;
    questions: Array<{ key: string; label: string; required: boolean }>;
  }): Promise<{
    coverLetter: string;
    responses: Array<{ key: string; answerText: string | null }>;
  }>;
}

export interface QualityValidatorService {
  validateDraft(input: {
    profile: unknown;
    draft: unknown;
  }): Promise<{ valid: boolean; missingFields: string[]; warnings: string[] }>;
}
