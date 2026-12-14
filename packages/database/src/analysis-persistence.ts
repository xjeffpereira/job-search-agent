import { Prisma } from '@prisma/client';
import { prisma } from './index';

export interface PersistJobAnalysisInput {
  jobId: string;
  resumeId: string;
  resumeVersion: number;
  model: string;
  promptVersion: string;
  tokensUsed: number;
  output: {
    score: number;
    classification: 'HIGH' | 'INTERMEDIATE' | 'LOW';
    appliedWeights: Record<string, number>;
    strengths: string[];
    gaps: string[];
    missingMandatoryRequirements: string[];
    mandatoryRequirementsMet: boolean;
    recommendation: 'RECOMMEND' | 'REVIEW' | 'SKIP';
    explanation: string;
  };
}

export async function persistJobAnalysisResult(
  input: PersistJobAnalysisInput,
) {
  return prisma.$transaction(async (tx) => {
    const analysis = await tx.jobAnalysis.upsert({
      where: {
        jobId_resumeId_promptVersion: {
          jobId: input.jobId,
          resumeId: input.resumeId,
          promptVersion: input.promptVersion,
        },
      },
      update: {
        resumeVersion: input.resumeVersion,
        model: input.model,
        tokensUsed: input.tokensUsed,
        score: input.output.score,
        scoreBreakdownJson: input.output.appliedWeights as unknown as Prisma.InputJsonValue,
        classification: input.output.classification,
        strengths: input.output.strengths,
        gaps: input.output.gaps,
        missingMandatoryRequirements: input.output.missingMandatoryRequirements,
        mandatoryRequirementsMet: input.output.mandatoryRequirementsMet,
        recommendation: input.output.recommendation,
        explanation: input.output.explanation,
        rawValidatedJson: input.output as unknown as Prisma.InputJsonValue,
      },
      create: {
        jobId: input.jobId,
        resumeId: input.resumeId,
        resumeVersion: input.resumeVersion,
        model: input.model,
        promptVersion: input.promptVersion,
        tokensUsed: input.tokensUsed,
        score: input.output.score,
        scoreBreakdownJson: input.output.appliedWeights as unknown as Prisma.InputJsonValue,
        classification: input.output.classification,
        strengths: input.output.strengths,
        gaps: input.output.gaps,
        missingMandatoryRequirements: input.output.missingMandatoryRequirements,
        mandatoryRequirementsMet: input.output.mandatoryRequirementsMet,
        recommendation: input.output.recommendation,
        explanation: input.output.explanation,
        rawValidatedJson: input.output as unknown as Prisma.InputJsonValue,
      },
    });

    await tx.job.update({
      where: { id: input.jobId },
      data: { status: 'ANALYZED' },
    });

    return analysis;
  });
}
