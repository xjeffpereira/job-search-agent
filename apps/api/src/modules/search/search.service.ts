import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, prisma } from '@job-search/database';
import { DEFAULT_SOURCE_CAPABILITIES } from '@job-search/integrations';
import {
  careerSiteSourceConfigSchema,
  type CreateSearchConfigInput,
  type TriggerManualSearchInput,
  type UpdateJobSourceInput,
  type UpdateSearchConfigInput,
} from '@job-search/shared';
import { SearchQueueService } from './search-queue.service';

export function computeNextRunAt(
  isActive: boolean,
  isPaused: boolean,
  intervalMinutes: number,
  fromDate: Date = new Date(),
): Date | null {
  if (!isActive || isPaused) {
    return null;
  }
  return new Date(fromDate.getTime() + intervalMinutes * 60 * 1000);
}

@Injectable()
export class SearchService {
  constructor(
    @Inject(SearchQueueService)
    private readonly searchQueue: SearchQueueService,
  ) {}

  async listConfigs(userId: string) {
    return prisma.searchConfig.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getConfig(userId: string, configId: string) {
    const config = await prisma.searchConfig.findFirst({
      where: { id: configId, userId },
    });
    if (!config) {
      throw new NotFoundException('Configuração de busca não encontrada');
    }
    return config;
  }

  async createConfig(userId: string, input: CreateSearchConfigInput) {
    const nextRunAt = computeNextRunAt(
      input.isActive,
      input.isPaused,
      input.intervalMinutes,
    );

    return prisma.searchConfig.create({
      data: {
        userId,
        name: input.name,
        roles: input.roles,
        keywords: input.keywords,
        excludedKeywords: input.excludedKeywords,
        seniorities: input.seniorities,
        modalities: input.modalities,
        contractTypes: input.contractTypes,
        salaryMin: input.salaryMin ?? null,
        salaryMax: input.salaryMax ?? null,
        location: input.location ?? null,
        language: input.language,
        minCompatibilityScore: input.minCompatibilityScore,
        intervalMinutes: input.intervalMinutes,
        isActive: input.isActive,
        isPaused: input.isPaused,
        nextRunAt,
      },
    });
  }

  async updateConfig(
    userId: string,
    configId: string,
    input: UpdateSearchConfigInput,
  ) {
    const existing = await this.getConfig(userId, configId);

    const effectiveMin =
      input.salaryMin !== undefined ? input.salaryMin : existing.salaryMin;
    const effectiveMax =
      input.salaryMax !== undefined ? input.salaryMax : existing.salaryMax;

    if (
      effectiveMin !== null &&
      effectiveMax !== null &&
      effectiveMin > effectiveMax
    ) {
      throw new BadRequestException('salaryMin não pode ser maior que salaryMax');
    }

    const nextIsActive =
      input.isActive !== undefined ? input.isActive : existing.isActive;
    const nextIsPaused =
      input.isPaused !== undefined ? input.isPaused : existing.isPaused;
    const nextInterval =
      input.intervalMinutes !== undefined
        ? input.intervalMinutes
        : existing.intervalMinutes;

    const nextRunAt = computeNextRunAt(nextIsActive, nextIsPaused, nextInterval);

    return prisma.searchConfig.update({
      where: { id: existing.id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.roles !== undefined ? { roles: input.roles } : {}),
        ...(input.keywords !== undefined ? { keywords: input.keywords } : {}),
        ...(input.excludedKeywords !== undefined
          ? { excludedKeywords: input.excludedKeywords }
          : {}),
        ...(input.seniorities !== undefined
          ? { seniorities: input.seniorities }
          : {}),
        ...(input.modalities !== undefined
          ? { modalities: input.modalities }
          : {}),
        ...(input.contractTypes !== undefined
          ? { contractTypes: input.contractTypes }
          : {}),
        ...(input.salaryMin !== undefined ? { salaryMin: input.salaryMin } : {}),
        ...(input.salaryMax !== undefined ? { salaryMax: input.salaryMax } : {}),
        ...(input.location !== undefined ? { location: input.location } : {}),
        ...(input.language !== undefined ? { language: input.language } : {}),
        ...(input.minCompatibilityScore !== undefined
          ? { minCompatibilityScore: input.minCompatibilityScore }
          : {}),
        ...(input.intervalMinutes !== undefined
          ? { intervalMinutes: input.intervalMinutes }
          : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        ...(input.isPaused !== undefined ? { isPaused: input.isPaused } : {}),
        nextRunAt,
      },
    });
  }

  async activateConfig(userId: string, configId: string) {
    const existing = await this.getConfig(userId, configId);
    return prisma.searchConfig.update({
      where: { id: existing.id },
      data: {
        isActive: true,
        nextRunAt: computeNextRunAt(
          true,
          existing.isPaused,
          existing.intervalMinutes,
        ),
      },
    });
  }

  async deactivateConfig(userId: string, configId: string) {
    const existing = await this.getConfig(userId, configId);
    return prisma.searchConfig.update({
      where: { id: existing.id },
      data: {
        isActive: false,
        nextRunAt: null,
      },
    });
  }

  async pauseConfig(userId: string, configId: string) {
    const existing = await this.getConfig(userId, configId);
    return prisma.searchConfig.update({
      where: { id: existing.id },
      data: {
        isPaused: true,
        nextRunAt: null,
      },
    });
  }

  async resumeConfig(userId: string, configId: string) {
    const existing = await this.getConfig(userId, configId);
    return prisma.searchConfig.update({
      where: { id: existing.id },
      data: {
        isPaused: false,
        nextRunAt: computeNextRunAt(
          existing.isActive,
          false,
          existing.intervalMinutes,
        ),
      },
    });
  }

  async deleteConfig(userId: string, configId: string): Promise<void> {
    const existing = await this.getConfig(userId, configId);
    await prisma.searchConfig.delete({
      where: { id: existing.id },
    });
  }

  async triggerManualSearch(
    userId: string,
    configId: string,
    input?: TriggerManualSearchInput,
  ) {
    const config = await this.getConfig(userId, configId);

    const automationConfig = await prisma.automationConfig.findUnique({
      where: { userId },
      select: { isPaused: true },
    });
    if (automationConfig?.isPaused) {
      throw new ConflictException(
        'Automação global pausada pelo usuário (RN015)',
      );
    }

    if (!config.isActive) {
      throw new BadRequestException(
        'Ative a configuração de busca antes de disparar manualmente',
      );
    }

    const uniqueRequestedIds =
      input?.sourceIds && input.sourceIds.length > 0
        ? [...new Set(input.sourceIds)]
        : undefined;

    const sources = await prisma.jobSource.findMany({
      where: {
        userId,
        isEnabled: true,
        ...(uniqueRequestedIds ? { id: { in: uniqueRequestedIds } } : {}),
      },
      orderBy: { displayName: 'asc' },
    });

    if (
      uniqueRequestedIds &&
      sources.length !== uniqueRequestedIds.length
    ) {
      throw new BadRequestException(
        'Uma ou mais fontes selecionadas não existem ou estão desabilitadas',
      );
    }

    if (sources.length === 0) {
      throw new BadRequestException(
        'Nenhuma fonte de pesquisa habilitada para executar a busca',
      );
    }

    const searchableSources = sources.filter((s) => s.searchAvailable);
    const assistedOnlySources = sources.filter((s) => !s.searchAvailable);

    if (searchableSources.length === 0) {
      throw new BadRequestException(
        'Nenhuma fonte habilitada possui busca automática disponível; utilize ingestão manual por URL ou habilite uma fonte Tier 1.',
      );
    }

    const alreadyPending = await this.searchQueue.hasPendingJobForConfig(
      config.id,
    );
    if (alreadyPending) {
      throw new ConflictException(
        'Já existe uma busca em andamento ou na fila para esta configuração',
      );
    }

    const now = new Date();
    const enqueued = await this.searchQueue.enqueueSearch({
      searchConfigId: config.id,
      userId,
      trigger: 'MANUAL',
      sourceIds: searchableSources.map((s) => s.id),
      requestedAt: now.toISOString(),
    });

    try {
      await prisma.searchConfig.update({
        where: { id: config.id },
        data: {
          lastRunAt: now,
          nextRunAt: computeNextRunAt(
            config.isActive,
            config.isPaused,
            config.intervalMinutes,
            now,
          ),
        },
      });
    } catch (error) {
      await this.searchQueue.removeJob(enqueued.jobId);
      throw error;
    }

    return {
      status: 'ENQUEUED' as const,
      jobId: enqueued.jobId,
      queue: enqueued.queue,
      enqueuedAt: enqueued.enqueuedAt,
      searchConfigId: config.id,
      sources: searchableSources.map((s) => ({
        id: s.id,
        provider: s.provider,
        displayName: s.displayName,
        searchAvailable: s.searchAvailable,
        applyMode: s.applyMode,
      })),
      assistedOnlySources: assistedOnlySources.map((s) => ({
        id: s.id,
        provider: s.provider,
        displayName: s.displayName,
        searchAvailable: s.searchAvailable,
        applyMode: s.applyMode,
      })),
    };
  }

  async listSources(userId: string) {
    return prisma.jobSource.findMany({
      where: { userId },
      orderBy: [{ tier: 'asc' }, { displayName: 'asc' }],
    });
  }

  async updateSource(
    userId: string,
    sourceId: string,
    input: UpdateJobSourceInput,
  ) {
    const source = await prisma.jobSource.findFirst({
      where: { id: sourceId, userId },
    });
    if (!source) {
      throw new NotFoundException('Fonte de pesquisa não encontrada');
    }

    if (input.applyMode === 'API') {
      const capabilities = DEFAULT_SOURCE_CAPABILITIES.find(
        (cap) => cap.provider === source.provider,
      );
      if (!capabilities?.apiApplyAvailable) {
        throw new BadRequestException(
          `Fonte ${source.displayName} não possui integração oficial via API para envio de candidaturas; utilize BROWSER_ASSISTED ou MANUAL.`,
        );
      }
    }

    let validatedConfigJson: Prisma.InputJsonValue | undefined;
    if (input.configJson !== undefined) {
      if (source.provider !== 'CAREER_SITE') {
        throw new BadRequestException(
          `Configuração avançada (configJson) não suportada para a fonte ${source.displayName} no MVP`,
        );
      }

      const parsed = careerSiteSourceConfigSchema.safeParse(input.configJson);
      if (!parsed.success) {
        throw new BadRequestException(
          'Configuração inválida para Sites de Empresas e ATS Públicos',
        );
      }
      validatedConfigJson = parsed.data as unknown as Prisma.InputJsonValue;
    }

    return prisma.jobSource.update({
      where: { id: source.id },
      data: {
        ...(input.isEnabled !== undefined ? { isEnabled: input.isEnabled } : {}),
        ...(input.applyMode !== undefined ? { applyMode: input.applyMode } : {}),
        ...(validatedConfigJson !== undefined
          ? { configJson: validatedConfigJson }
          : {}),
      },
    });
  }

  async toggleSource(userId: string, sourceId: string) {
    const source = await prisma.jobSource.findFirst({
      where: { id: sourceId, userId },
    });
    if (!source) {
      throw new NotFoundException('Fonte de pesquisa não encontrada');
    }

    return prisma.jobSource.update({
      where: { id: source.id },
      data: { isEnabled: !source.isEnabled },
    });
  }
}
