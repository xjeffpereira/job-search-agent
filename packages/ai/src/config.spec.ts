import { describe, expect, it } from 'vitest';
import { jobAnalysisOutputSchema, parseGeminiConfig } from './index';

describe('ai config and schemas', () => {
  it('parses valid Gemini config with default model', () => {
    const cfg = parseGeminiConfig({ GEMINI_API_KEY: 'test-key' });
    expect(cfg).toEqual({ apiKey: 'test-key', model: 'gemini-3.5-flash-lite' });
  });

  it('rejects missing GEMINI_API_KEY', () => {
    expect(() => parseGeminiConfig({})).toThrow();
  });

  it('validates structured job analysis output with proportional weights', () => {
    const parsed = jobAnalysisOutputSchema.parse({
      score: 88,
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
      strengths: ['Levantamento de requisitos'],
      gaps: [],
      missingMandatoryRequirements: [],
      mandatoryRequirementsMet: true,
      recommendation: 'RECOMMEND',
      explanation: 'Perfil aderente aos requisitos da vaga.',
    });

    expect(parsed.salaryDisclosed).toBe(false);
    expect(parsed.mandatoryRequirementsMet).toBe(true);
  });
});
