import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  ApplicationDraftValidationError,
  GeminiApplicationWriter,
} from '@job-search/ai';
import {
  buildApprovedSnapshot,
  computeMissingFields,
  createNotificationRecord,
  createPreparedApplicationTx,
  Prisma,
  prisma,
} from '@job-search/database';
import type {
  ApproveApplicationInput,
  CompleteAssistedInput,
  CreateApplicationInput,
  ListApplicationsQuery,
  RejectApplicationInput,
  UpdateApplicationInput,
  UpdateOutcomeInput,
} from '@job-search/shared';
import { ApplicationSubmitQueueService } from './application-submit-queue.service';

export const APPLICATION_WRITER_PROVIDER = 'APPLICATION_WRITER_PROVIDER';

const APPLICATION_DETAIL_INCLUDE = {
  job: {
    include: {
      source: {
        select: {
          id: true,
          displayName: true,
          provider: true,
          integrationMethod: true,
        },
      },
      analyses: {
        orderBy: { createdAt: 'desc' as const },
        take: 1,
      },
    },
  },
  resume: {
    select: {
      id: true,
      originalFileName: true,
      version: true,
      isActive: true,
      confirmedAt: true,
    },
  },
  responses: {
    orderBy: { questionKey: 'asc' as const },
  },
  logs: {
    orderBy: { createdAt: 'desc' as const },
  },
};

const EDITABLE_STATUSES = new Set([
  'DRAFT',
  'PENDING_REVIEW',
  'APPROVED',
  'NEEDS_ACTION',
  'FAILED',
]);

const TERMINABLE_STATUSES = [
  'DRAFT',
  'PENDING_REVIEW',
  'APPROVED',
  'NEEDS_ACTION',
  'FAILED',
] as const;

@Injectable()
export class ApplicationsService {
  constructor(
    @Optional()
    @Inject(APPLICATION_WRITER_PROVIDER)
    private readonly writer: GeminiApplicationWriter | null,
    @Optional()
    @Inject(ApplicationSubmitQueueService)
    private readonly submitQueue?: ApplicationSubmitQueueService | null,
  ) {}

  private resolveWriter(): GeminiApplicationWriter | null {
    if (this.writer) {
      return this.writer;
    }
    if (!process.env.GEMINI_API_KEY) {
      return null;
    }
    return new GeminiApplicationWriter();
  }

  async listApplications(userId: string, query: ListApplicationsQuery) {
    const where: Prisma.ApplicationWhereInput = {
      userId,
      deletedAt: null,
      ...(query.status ? { status: query.status } : {}),
    };

    const [items, total] = await Promise.all([
      prisma.application.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        include: {
          job: {
            include: {
              source: {
                select: {
                  id: true,
                  displayName: true,
                  provider: true,
                },
              },
              analyses: {
                orderBy: { createdAt: 'desc' },
                take: 1,
              },
            },
          },
          resume: {
            select: {
              id: true,
              originalFileName: true,
              version: true,
            },
          },
          _count: {
            select: {
              responses: true,
              logs: true,
            },
          },
        },
      }),
      prisma.application.count({ where }),
    ]);

    return {
      items,
      total,
      page: query.page,
      limit: query.limit,
    };
  }

  async getApplication(userId: string, id: string) {
    const application = await prisma.application.findFirst({
      where: { id, userId, deletedAt: null },
      include: APPLICATION_DETAIL_INCLUDE,
    });
    if (!application) {
      throw new NotFoundException('Candidatura não encontrada');
    }
    return application;
  }

  async createApplication(userId: string, input: CreateApplicationInput) {
    const job = await prisma.job.findFirst({
      where: { id: input.jobId, userId, deletedAt: null },
    });
    if (!job) {
      throw new NotFoundException('Vaga não encontrada');
    }
    if (job.status === 'EXPIRED' || (job.expiresAt && job.expiresAt <= new Date())) {
      throw new BadRequestException('Vaga expirada não aceita novas candidaturas');
    }

    const existingActive = await prisma.application.findFirst({
      where: {
        userId,
        jobId: input.jobId,
        deletedAt: null,
        status: { notIn: ['CANCELLED', 'REJECTED'] },
      },
      select: { id: true, status: true },
    });
    if (existingActive) {
      throw new ConflictException(
        'Já existe uma candidatura ativa para esta vaga (RN001)',
      );
    }

    const resume = input.resumeId
      ? await prisma.resume.findFirst({
          where: { id: input.resumeId, userId, deletedAt: null },
        })
      : await prisma.resume.findFirst({
          where: { userId, isActive: true, deletedAt: null },
          orderBy: { version: 'desc' },
        });

    if (!resume) {
      throw new BadRequestException(
        'Nenhum currículo disponível para preparar a candidatura',
      );
    }
    if (!resume.confirmedAt) {
      throw new BadRequestException(
        'Confirme os dados extraídos do currículo antes de preparar candidaturas',
      );
    }

    const profile = await prisma.professionalProfile.findUnique({
      where: { userId },
      include: {
        user: { select: { name: true } },
        experiences: true,
        skills: true,
        education: true,
        certifications: true,
      },
    });
    if (!profile) {
      throw new NotFoundException('Perfil profissional não encontrado');
    }

    const questions = input.questions ?? [];
    let coverLetter: string | null = null;
    let aiMissingFields: string[] = [];
    let draftedQuestions = questions.map((q) => ({
      key: q.key,
      label: q.label,
      required: q.required ?? false,
      answerText: q.answerText ?? null,
    }));

    const writer = this.resolveWriter();
    if (writer) {
      try {
        const draft = await writer.draftApplication({
          profile: {
            fullName: profile.user.name,
            headline: profile.headline,
            summary: profile.summary,
            location: profile.location,
            experiences: profile.experiences.map((exp) => ({
              company: exp.company,
              role: exp.role,
              description: exp.description,
              startDate: exp.startDate?.toISOString().slice(0, 10) ?? null,
              endDate: exp.endDate?.toISOString().slice(0, 10) ?? null,
              isCurrent: exp.isCurrent,
            })),
            skills: profile.skills.map((skill) => ({
              name: skill.name,
              level: skill.level,
            })),
            education: profile.education.map((edu) => ({
              institution: edu.institution,
              degree: edu.degree,
              fieldOfStudy: edu.fieldOfStudy,
            })),
            certifications: profile.certifications.map((cert) => ({
              name: cert.name,
              issuer: cert.issuer,
            })),
          },
          job: {
            title: job.title,
            company: job.company,
            description: job.description,
          },
          questions: draftedQuestions.map((q) => ({
            key: q.key,
            label: q.label,
            required: q.required,
          })),
        });

        coverLetter = draft.coverLetter;
        aiMissingFields = draft.missingFields;
        const answerByKey = new Map(
          draft.responses.map((r) => [r.key, r.answerText]),
        );
        draftedQuestions = draftedQuestions.map((q) => ({
          ...q,
          answerText: q.answerText ?? answerByKey.get(q.key) ?? null,
        }));
      } catch (error) {
        if (error instanceof ApplicationDraftValidationError) {
          throw new UnprocessableEntityException(error.message);
        }
        throw new BadGatewayException(
          error instanceof Error
            ? `Falha ao preparar candidatura com Gemini: ${error.message}`
            : 'Falha ao preparar candidatura com Gemini',
        );
      }
    }

    try {
      return await createPreparedApplicationTx({
        userId,
        jobId: job.id,
        resumeId: resume.id,
        resumeVersion: resume.version,
        executionMode: input.executionMode ?? 'BROWSER_ASSISTED',
        coverLetter,
        questions: draftedQuestions,
        aiMissingFields,
        actor: 'USER',
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'Já existe uma candidatura ativa para esta vaga (RN001)',
        );
      }
      throw error;
    }
  }

  async updateApplication(
    userId: string,
    id: string,
    input: UpdateApplicationInput,
  ) {
    return prisma.$transaction(async (tx) => {
      const existing = await tx.application.findFirst({
        where: { id, userId, deletedAt: null },
        include: { responses: true },
      });
      if (!existing) {
        throw new NotFoundException('Candidatura não encontrada');
      }
      if (!EDITABLE_STATUSES.has(existing.status)) {
        throw new BadRequestException(
          `Candidatura no status ${existing.status} não pode ser editada`,
        );
      }

      let nextResumeId = existing.resumeId;
      let nextResumeVersion = existing.resumeVersion;
      if (input.resumeId && input.resumeId !== existing.resumeId) {
        const resume = await tx.resume.findFirst({
          where: { id: input.resumeId, userId, deletedAt: null },
        });
        if (!resume) {
          throw new NotFoundException('Currículo selecionado não encontrado');
        }
        if (!resume.confirmedAt) {
          throw new BadRequestException(
            'Confirme os dados extraídos do currículo antes de vinculá-lo',
          );
        }
        nextResumeId = resume.id;
        nextResumeVersion = resume.version;
      }

      if (input.responses) {
        for (const item of input.responses) {
          await tx.applicationResponse.upsert({
            where: {
              applicationId_questionKey: {
                applicationId: existing.id,
                questionKey: item.questionKey,
              },
            },
            update: {
              ...(item.questionLabel ? { questionLabel: item.questionLabel } : {}),
              answerText: item.answerText ?? '',
              ...(item.isRequired !== undefined ? { isRequired: item.isRequired } : {}),
              source: 'USER_EDITED',
            },
            create: {
              applicationId: existing.id,
              questionKey: item.questionKey,
              questionLabel: item.questionLabel ?? item.questionKey,
              answerText: item.answerText ?? '',
              isRequired: item.isRequired ?? false,
              source: 'USER_EDITED',
            },
          });
        }
      }

      const refreshedResponses = await tx.applicationResponse.findMany({
        where: { applicationId: existing.id },
        orderBy: { questionKey: 'asc' },
      });

      const nextCoverLetter =
        input.coverLetter !== undefined ? input.coverLetter : existing.coverLetter;
      const nextExecutionMode = input.executionMode ?? existing.executionMode;
      const missingFields = computeMissingFields(
        nextCoverLetter,
        refreshedResponses,
      );

      const wasApproved = existing.status === 'APPROVED';
      const hasContentChange =
        (input.resumeId !== undefined && input.resumeId !== existing.resumeId) ||
        (input.coverLetter !== undefined && input.coverLetter !== existing.coverLetter) ||
        (input.executionMode !== undefined &&
          input.executionMode !== existing.executionMode) ||
        (input.responses !== undefined && input.responses.length > 0);
      const shouldInvalidateApproval = wasApproved && hasContentChange;
      const now = new Date();

      const updated = await tx.application.update({
        where: { id: existing.id },
        data: {
          resumeId: nextResumeId,
          resumeVersion: nextResumeVersion,
          coverLetter: nextCoverLetter,
          executionMode: nextExecutionMode,
          missingFields,
          ...(shouldInvalidateApproval
            ? {
                status: 'PENDING_REVIEW',
                approvedAt: null,
                approvedSnapshot: Prisma.DbNull,
                approvedContentHash: null,
                approvalInvalidatedAt: now,
              }
            : {}),
        },
        select: { id: true, status: true },
      });

      await tx.applicationLog.create({
        data: {
          applicationId: existing.id,
          eventType: shouldInvalidateApproval
            ? 'APPROVAL_INVALIDATED'
            : 'APPLICATION_EDITED',
          previousStatus: existing.status,
          newStatus: updated.status,
          actor: 'USER',
          message: shouldInvalidateApproval
            ? 'Alteração após aprovação invalidou o snapshot anterior (RN007)'
            : 'Conteúdo da candidatura atualizado pelo usuário',
        },
      });

      return tx.application.findFirstOrThrow({
        where: { id: existing.id, userId },
        include: APPLICATION_DETAIL_INCLUDE,
      });
    });
  }

  async approveApplication(
    userId: string,
    id: string,
    _input: ApproveApplicationInput,
  ) {
    const approved = await prisma.$transaction(async (tx) => {
      const existing = await tx.application.findFirst({
        where: { id, userId, deletedAt: null },
        include: {
          job: true,
          resume: {
            select: { id: true, deletedAt: true, confirmedAt: true },
          },
          responses: { orderBy: { questionKey: 'asc' } },
        },
      });
      if (!existing) {
        throw new NotFoundException('Candidatura não encontrada');
      }
      if (existing.status !== 'PENDING_REVIEW') {
        throw new ConflictException(
          `Apenas candidaturas em PENDING_REVIEW podem ser aprovadas (status atual: ${existing.status})`,
        );
      }
      if (
        !existing.resume ||
        existing.resume.deletedAt !== null ||
        !existing.resume.confirmedAt
      ) {
        throw new BadRequestException(
          'Currículo vinculado está indisponível ou não confirmado',
        );
      }
      if (
        existing.job.deletedAt !== null ||
        existing.job.status === 'EXPIRED' ||
        (existing.job.expiresAt && existing.job.expiresAt <= new Date())
      ) {
        throw new BadRequestException(
          'Vaga indisponível ou expirada não pode ser aprovada',
        );
      }

      const missingFields = computeMissingFields(
        existing.coverLetter,
        existing.responses,
      );
      if (missingFields.length > 0) {
        throw new BadRequestException(
          `Preencha os campos obrigatórios antes de aprovar (RN008): ${missingFields.join(', ')}`,
        );
      }

      const approvedAt = new Date();
      const { snapshot, contentHash } = buildApprovedSnapshot({
        applicationId: existing.id,
        jobId: existing.jobId,
        resumeId: existing.resumeId,
        resumeVersion: existing.resumeVersion,
        executionMode: existing.executionMode,
        coverLetter: existing.coverLetter ?? '',
        responses: existing.responses.map((r) => ({
          questionKey: r.questionKey,
          questionLabel: r.questionLabel,
          answerText: r.answerText,
          isRequired: r.isRequired,
        })),
        approvedAt: approvedAt.toISOString(),
      });

      const result = await tx.application.updateMany({
        where: {
          id: existing.id,
          userId,
          status: 'PENDING_REVIEW',
          deletedAt: null,
        },
        data: {
          status: 'APPROVED',
          approvedSnapshot: snapshot as unknown as Prisma.InputJsonValue,
          approvedContentHash: contentHash,
          approvedAt,
          approvalInvalidatedAt: null,
          missingFields: [],
        },
      });

      if (result.count === 0) {
        throw new ConflictException(
          'Candidatura foi alterada ou aprovada concorrentemente',
        );
      }

      await tx.applicationLog.create({
        data: {
          applicationId: existing.id,
          eventType: 'APPROVED',
          previousStatus: 'PENDING_REVIEW',
          newStatus: 'APPROVED',
          actor: 'USER',
          message: 'Candidatura aprovada explicitamente com snapshot imutável (RN006/RN007)',
          metadataJson: { approvedContentHash: contentHash },
        },
      });

      return tx.application.findFirstOrThrow({
        where: { id: existing.id, userId },
        include: APPLICATION_DETAIL_INCLUDE,
      });
    });

    await createNotificationRecord({
      userId,
      type: 'APPLICATION_APPROVED',
      title: `Candidatura aprovada: ${approved.job.title}`,
      body: `Você aprovou a candidatura para ${approved.job.title} em ${approved.job.company}.`,
      entityType: 'APPLICATION',
      entityId: approved.id,
    }).catch(() => undefined);

    return approved;
  }

  async rejectApplication(
    userId: string,
    id: string,
    input: RejectApplicationInput,
  ) {
    return this.transitionToTerminalStatus(
      userId,
      id,
      'REJECTED',
      'REJECTED',
      input.reason ? `Candidatura rejeitada: ${input.reason}` : 'Candidatura rejeitada pelo usuário',
    );
  }

  async cancelApplication(userId: string, id: string) {
    return this.transitionToTerminalStatus(
      userId,
      id,
      'CANCELLED',
      'CANCELLED',
      'Candidatura cancelada pelo usuário',
    );
  }

  private async transitionToTerminalStatus(
    userId: string,
    id: string,
    targetStatus: 'REJECTED' | 'CANCELLED',
    eventType: string,
    message: string,
  ) {
    return prisma.$transaction(async (tx) => {
      const existing = await tx.application.findFirst({
        where: { id, userId, deletedAt: null },
        select: { id: true, status: true },
      });
      if (!existing) {
        throw new NotFoundException('Candidatura não encontrada');
      }

      const updated = await tx.application.updateMany({
        where: {
          id,
          userId,
          deletedAt: null,
          status: { in: [...TERMINABLE_STATUSES] },
        },
        data: {
          status: targetStatus,
          approvedAt: null,
          approvedSnapshot: Prisma.DbNull,
          approvedContentHash: null,
        },
      });

      if (updated.count === 0) {
        throw new ConflictException(
          `Candidatura no status ${existing.status} não pode ser alterada para ${targetStatus}`,
        );
      }

      await tx.applicationLog.create({
        data: {
          applicationId: id,
          eventType,
          previousStatus: existing.status,
          newStatus: targetStatus,
          actor: 'USER',
          message,
        },
      });

      return tx.application.findFirstOrThrow({
        where: { id, userId },
        include: APPLICATION_DETAIL_INCLUDE,
      });
    });
  }

  async updateOutcome(userId: string, id: string, input: UpdateOutcomeInput) {
    return prisma.$transaction(async (tx) => {
      const existing = await tx.application.findFirst({
        where: { id, userId, deletedAt: null },
        select: { id: true, status: true, outcomeStatus: true },
      });
      if (!existing) {
        throw new NotFoundException('Candidatura não encontrada');
      }
      if (existing.status !== 'SUBMITTED') {
        throw new BadRequestException(
          'Desfecho só pode ser atualizado após envio confirmado (SUBMITTED)',
        );
      }

      const updated = await tx.application.update({
        where: { id },
        data: {
          outcomeStatus: input.outcomeStatus,
        },
        include: APPLICATION_DETAIL_INCLUDE,
      });

      await tx.applicationLog.create({
        data: {
          applicationId: id,
          eventType: 'OUTCOME_UPDATED',
          previousStatus: existing.status,
          newStatus: existing.status,
          actor: 'USER',
          message: input.note
            ? `Desfecho atualizado para ${input.outcomeStatus}: ${input.note}`
            : `Desfecho atualizado para ${input.outcomeStatus}`,
          metadataJson: {
            previousOutcome: existing.outcomeStatus,
            newOutcome: input.outcomeStatus,
          },
        },
      });

      return updated;
    });
  }

  async submitApplication(userId: string, id: string) {
    const existing = await prisma.application.findFirst({
      where: { id, userId, deletedAt: null },
      include: {
        job: true,
        responses: { orderBy: { questionKey: 'asc' } },
      },
    });
    if (!existing) {
      throw new NotFoundException('Candidatura não encontrada');
    }
    if (existing.status !== 'APPROVED') {
      throw new ConflictException(
        `Candidatura precisa estar APPROVED para envio (status atual: ${existing.status})`,
      );
    }
    if (
      existing.job.deletedAt !== null ||
      existing.job.status === 'EXPIRED' ||
      (existing.job.expiresAt && existing.job.expiresAt <= new Date())
    ) {
      throw new BadRequestException('Vaga expirada ou indisponível (RN013)');
    }

    const { contentHash } = buildApprovedSnapshot({
      applicationId: existing.id,
      jobId: existing.jobId,
      resumeId: existing.resumeId,
      resumeVersion: existing.resumeVersion,
      executionMode: existing.executionMode,
      coverLetter: existing.coverLetter ?? '',
      responses: existing.responses.map((r) => ({
        questionKey: r.questionKey,
        questionLabel: r.questionLabel,
        answerText: r.answerText,
        isRequired: r.isRequired,
      })),
      approvedAt: existing.approvedAt?.toISOString() ?? '',
    });

    if (!existing.approvedContentHash || existing.approvedContentHash !== contentHash) {
      throw new ConflictException(
        'Hash do snapshot divergente do conteúdo atual (RN007). Reaprove antes de enviar.',
      );
    }

    const automationConfig = await prisma.automationConfig.findUnique({
      where: { userId },
    });
    if (automationConfig?.isPaused) {
      throw new BadRequestException(
        'Automação pausada pelo usuário (RN015). Retome antes de enviar.',
      );
    }

    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const sentToday = await prisma.application.count({
      where: {
        userId,
        status: 'SUBMITTED',
        submittedAt: { gte: startOfDay },
      },
    });
    const maxPerDay = automationConfig?.maxApplicationsPerDay ?? 5;
    if (sentToday >= maxPerDay) {
      throw new BadRequestException(
        `Limite diário de ${maxPerDay} candidaturas atingido`,
      );
    }

    if (!this.submitQueue) {
      throw new BadRequestException('Serviço de fila de envio não inicializado');
    }

    const enqueued = await this.submitQueue.enqueueSubmission(userId, existing.id);
    await prisma.applicationLog.create({
      data: {
        applicationId: existing.id,
        eventType: 'SUBMISSION_QUEUED',
        previousStatus: existing.status,
        newStatus: existing.status,
        actor: 'USER',
        message: 'Envio enfileirado para execução pelo worker',
        metadataJson: { jobId: enqueued.jobId },
      },
    });

    return {
      queued: true,
      applicationId: existing.id,
      jobId: enqueued.jobId,
      deduplicated: enqueued.deduplicated,
    };
  }

  async completeAssisted(
    userId: string,
    id: string,
    input: CompleteAssistedInput,
  ) {
    return prisma.$transaction(async (tx) => {
      const existing = await tx.application.findFirst({
        where: { id, userId, deletedAt: null },
        select: { id: true, status: true },
      });
      if (!existing) {
        throw new NotFoundException('Candidatura não encontrada');
      }

      const updated = await tx.application.updateMany({
        where: {
          id,
          userId,
          status: 'NEEDS_ACTION',
          deletedAt: null,
        },
        data: {
          status: 'SUBMITTED',
          submissionConfirmationRef: input.submissionConfirmationRef,
          submittedAt: new Date(),
          failureReason: null,
        },
      });

      if (updated.count === 0) {
        throw new ConflictException(
          `Apenas candidaturas em NEEDS_ACTION podem ser confirmadas manualmente (status atual: ${existing.status})`,
        );
      }

      await tx.applicationLog.create({
        data: {
          applicationId: id,
          eventType: 'ASSISTED_SUBMISSION_CONFIRMED',
          previousStatus: 'NEEDS_ACTION',
          newStatus: 'SUBMITTED',
          actor: 'USER',
          message: input.note
            ? `Envio assistido/manual confirmado (${input.submissionConfirmationRef}): ${input.note}`
            : `Envio assistido/manual confirmado (${input.submissionConfirmationRef})`,
          metadataJson: {
            submissionConfirmationRef: input.submissionConfirmationRef,
          },
        },
      });

      return tx.application.findFirstOrThrow({
        where: { id, userId },
        include: APPLICATION_DETAIL_INCLUDE,
      });
    });
  }
}
