import {
  BadGatewayException,
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  GeminiJobAnalyzer,
  JobAnalysisValidationError,
  passesDeterministicPreFilter,
} from '@job-search/ai';
import { persistJobAnalysisResult, prisma } from '@job-search/database';

export const JOB_ANALYZER_PROVIDER = 'JOB_ANALYZER_PROVIDER';

@Injectable()
export class AnalysisService {
  constructor(
    @Optional()
    @Inject(JOB_ANALYZER_PROVIDER)
    private readonly analyzer: GeminiJobAnalyzer | null,
  ) {}

  private resolveAnalyzer(): GeminiJobAnalyzer {
    if (this.analyzer) {
      return this.analyzer;
    }
    if (!process.env.GEMINI_API_KEY) {
      throw new BadRequestException(
        'GEMINI_API_KEY não configurada para análise de compatibilidade',
      );
    }
    return new GeminiJobAnalyzer();
  }

  async analyzeJobForUser(userId: string, jobId: string) {
    const job = await prisma.job.findFirst({
      where: { id: jobId, userId, deletedAt: null },
    });
    if (!job) {
      throw new NotFoundException('Vaga não encontrada');
    }
    if (job.status === 'EXPIRED' || (job.expiresAt && job.expiresAt <= new Date())) {
      throw new BadRequestException('Vaga expirada não pode ser analisada');
    }

    const activeResume = await prisma.resume.findFirst({
      where: { userId, isActive: true, deletedAt: null },
      orderBy: { version: 'desc' },
    });
    if (!activeResume) {
      throw new BadRequestException(
        'Cadastre e ative um currículo antes de analisar vagas (RN003)',
      );
    }
    if (!activeResume.confirmedAt) {
      throw new BadRequestException(
        'Confirme os dados extraídos do currículo ativo antes de analisar vagas',
      );
    }

    const profile = await prisma.professionalProfile.findUnique({
      where: { userId },
      include: {
        experiences: true,
        skills: true,
        education: true,
        certifications: true,
      },
    });
    if (!profile) {
      throw new NotFoundException('Perfil profissional não encontrado');
    }

    const activeSearch = await prisma.searchConfig.findFirst({
      where: { userId, isActive: true },
      orderBy: { updatedAt: 'desc' },
    });

    if (activeSearch) {
      const preFilter = passesDeterministicPreFilter(job, {
        excludedKeywords: activeSearch.excludedKeywords,
        modalities: activeSearch.modalities,
      });
      if (!preFilter.passed) {
        await prisma.job.update({
          where: { id: job.id },
          data: { status: 'DISCARDED' },
        });
        return {
          status: 'PRE_FILTERED_OUT' as const,
          reason: preFilter.reason,
          analysis: null,
        };
      }
    }

    const analyzer = this.resolveAnalyzer();
    let result;
    try {
      result = await analyzer.analyzeJob({
        profile: {
          headline: profile.headline,
          summary: profile.summary,
          targetRoles: profile.targetRoles,
          seniorityLevels: profile.seniorityLevels,
          workModalities: profile.workModalities,
          contractTypes: profile.contractTypes,
          salaryMin: profile.salaryMin,
          salaryMax: profile.salaryMax,
          location: profile.location,
          languages: profile.languages,
          experiences: profile.experiences,
          skills: profile.skills,
          education: profile.education,
          certifications: profile.certifications,
        },
        job: {
          title: job.title,
          company: job.company,
          description: job.description,
          modality: job.modality,
          contractType: job.contractType,
          seniority: job.seniority,
          location: job.location,
          salaryMin: job.salaryMin,
          salaryMax: job.salaryMax,
          salaryDisclosed: job.salaryDisclosed,
        },
        resumeVersion: activeResume.version,
      });
    } catch (error) {
      if (error instanceof JobAnalysisValidationError) {
        throw new UnprocessableEntityException(error.message);
      }
      throw new BadGatewayException('Falha ao executar análise com Gemini');
    }

    const saved = await persistJobAnalysisResult({
      jobId: job.id,
      resumeId: activeResume.id,
      resumeVersion: activeResume.version,
      model: result.model,
      promptVersion: result.promptVersion,
      tokensUsed: result.tokensUsed,
      output: result.output,
    });

    return {
      status: 'ANALYZED' as const,
      reason: null,
      analysis: saved,
    };
  }

  async listAnalyses(userId: string) {
    return prisma.jobAnalysis.findMany({
      where: {
        job: { userId, deletedAt: null },
      },
      orderBy: [{ score: 'desc' }, { createdAt: 'desc' }],
      include: {
        job: {
          select: {
            id: true,
            title: true,
            company: true,
            url: true,
            modality: true,
            status: true,
          },
        },
      },
    });
  }

  async getAnalysis(userId: string, analysisId: string) {
    const analysis = await prisma.jobAnalysis.findFirst({
      where: {
        id: analysisId,
        job: { userId, deletedAt: null },
      },
      include: {
        job: true,
        resume: {
          select: { id: true, version: true, originalFileName: true },
        },
      },
    });

    if (!analysis) {
      throw new NotFoundException('Análise não encontrada');
    }

    return analysis;
  }
}
