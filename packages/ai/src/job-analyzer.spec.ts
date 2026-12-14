import type { GoogleGenAI } from '@google/genai';
import { describe, expect, it, vi } from 'vitest';
import {
  GeminiApplicationWriter,
  GeminiJobAnalyzer,
  JobAnalysisValidationError,
  classifyScore,
  computeAppliedWeights,
  passesDeterministicPreFilter,
} from './index';

describe('Job scoring, GeminiJobAnalyzer, and GeminiApplicationWriter', () => {
  it('redistributes weights proportionally when salaryDisclosed is false', () => {
    const weights = computeAppliedWeights({ salaryDisclosed: false });
    expect(weights.compensation).toBe(0);
    const total = Object.values(weights).reduce((a, b) => a + b, 0);
    expect(total).toBeCloseTo(100, 1);
    expect(weights.experience).toBeGreaterThan(30);
  });

  it('classifies compatibility scores according to MVP thresholds', () => {
    expect(classifyScore(90)).toBe('HIGH');
    expect(classifyScore(85)).toBe('HIGH');
    expect(classifyScore(84)).toBe('INTERMEDIATE');
    expect(classifyScore(75)).toBe('INTERMEDIATE');
    expect(classifyScore(74)).toBe('LOW');
  });

  it('filters excluded keywords and incompatible modalities deterministically', () => {
    expect(
      passesDeterministicPreFilter(
        { title: 'PO Senior', description: 'SAP obrigatório', modality: 'REMOTE' },
        { excludedKeywords: ['SAP'], modalities: ['REMOTE'] },
      ).passed,
    ).toBe(false);

    expect(
      passesDeterministicPreFilter(
        { title: 'PO Pleno', description: 'Scrum', modality: 'ONSITE' },
        { excludedKeywords: [], modalities: ['REMOTE'] },
      ).passed,
    ).toBe(false);
  });

  it('downgrades RECOMMEND to REVIEW when mandatoryRequirementsMet is false and validates JSON', async () => {
    const generateContent = vi.fn().mockResolvedValue({
      text: JSON.stringify({
        score: 82,
        classification: 'INTERMEDIATE',
        salaryDisclosed: false,
        appliedWeights: {
          experience: 33.33,
          skills: 27.78,
          seniority: 16.67,
          education: 11.11,
          modalityLocation: 11.11,
          compensation: 0,
        },
        strengths: ['Scrum'],
        gaps: ['Experiência com SAP'],
        missingMandatoryRequirements: ['SAP'],
        mandatoryRequirementsMet: false,
        recommendation: 'RECOMMEND',
        explanation: 'Falta requisito obrigatório SAP.',
      }),
      usageMetadata: { totalTokenCount: 450 },
    });

    const analyzer = new GeminiJobAnalyzer({
      client: { models: { generateContent } } as unknown as GoogleGenAI,
    });

    const res = await analyzer.analyzeJob({
      profile: { headline: 'Product Owner' },
      job: {
        title: 'PO Pleno',
        company: 'Acme',
        description: 'Requer SAP',
        salaryDisclosed: false,
      },
      resumeVersion: 2,
    });

    expect(res.output.recommendation).toBe('REVIEW');
    expect(res.output.classification).toBe('INTERMEDIATE');
    expect(res.tokensUsed).toBe(450);

    const badClient = {
      models: { generateContent: vi.fn().mockResolvedValue({ text: '{bad' }) },
    } as unknown as GoogleGenAI;
    await expect(
      new GeminiJobAnalyzer({ client: badClient }).analyzeJob({
        profile: {},
        job: { title: 'PO', company: 'X', description: 'Y', salaryDisclosed: false },
        resumeVersion: 1,
      }),
    ).rejects.toThrow(JobAnalysisValidationError);
  });

  it('flags missing required answers as null without inventing qualifications', async () => {
    const generateContent = vi.fn().mockResolvedValue({
      text: JSON.stringify({
        coverLetter: 'Apresentação baseada apenas no perfil.',
        responses: [
          { key: 'pretensao', answerText: 'R$ 7.500' },
          { key: 'cert_sap', answerText: null },
        ],
      }),
    });

    const writer = new GeminiApplicationWriter({
      client: { models: { generateContent } } as unknown as GoogleGenAI,
    });

    const draft = await writer.draftApplication({
      profile: { headline: 'PO' },
      job: { title: 'PO', company: 'Acme', description: 'Vaga PO' },
      questions: [
        { key: 'pretensao', label: 'Pretensão salarial', required: true },
        { key: 'cert_sap', label: 'Possui certificação SAP?', required: true },
      ],
    });

    expect(draft.missingFields).toEqual(['cert_sap']);
  });
});
