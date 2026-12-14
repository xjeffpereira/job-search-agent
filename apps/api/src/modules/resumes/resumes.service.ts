import { createHash } from 'node:crypto';
import {
  BadGatewayException,
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  UnauthorizedException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  GeminiResumeParser,
  ResumeParseValidationError,
  extractBasicPdfText,
  extractDocxText,
  redactSensitivePii,
  type ResumeParserService,
} from '@job-search/ai';
import { Prisma, prisma } from '@job-search/database';
import {
  parsedResumeSchema,
  type ConfirmResumeInput,
  type ParsedResume,
} from '@job-search/shared';
import { logger } from '../../common/logger';
import { PrivateStorageService } from '../../common/storage/private-storage.service';
import { validateResumeUpload } from './utils/file-validator';

export const RESUME_PARSER_PROVIDER = 'RESUME_PARSER_PROVIDER';

export type ExtractionStatus =
  | 'EXTRACTED'
  | 'SKIPPED_NO_API_KEY'
  | 'FAILED';

function parseOptionalDate(value: string | null | undefined): Date | null {
  if (!value) {
    return null;
  }
  const trimmed = value.trim();
  if (/^\d{4}$/.test(trimmed)) {
    return new Date(`${trimmed}-01-01T00:00:00.000Z`);
  }
  if (/^\d{4}-\d{2}$/.test(trimmed)) {
    return new Date(`${trimmed}-01T00:00:00.000Z`);
  }
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

@Injectable()
export class ResumesService {
  constructor(
    @Inject(PrivateStorageService)
    private readonly storage: PrivateStorageService,
    @Optional()
    @Inject(RESUME_PARSER_PROVIDER)
    private readonly parser: ResumeParserService | null,
  ) {}

  private resolveParser(): ResumeParserService | null {
    if (this.parser) {
      return this.parser;
    }
    if (process.env.GEMINI_API_KEY) {
      return new GeminiResumeParser();
    }
    return null;
  }

  private toPublicResume<T extends { storageKey?: string }>(
    resume: T,
  ): Omit<T, 'storageKey'> {
    const { storageKey: _omitted, ...publicFields } = resume;
    return publicFields;
  }

  private async extractLocalText(
    buffer: Buffer,
    mimeType: string,
  ): Promise<string | null> {
    try {
      const raw =
        mimeType === 'application/pdf'
          ? extractBasicPdfText(buffer)
          : await extractDocxText(buffer);
      return raw ? redactSensitivePii(raw) : null;
    } catch {
      return null;
    }
  }

  async uploadResume(
    userId: string,
    file: { buffer: Buffer; originalname: string; mimetype: string },
  ) {
    const validated = validateResumeUpload({
      buffer: file.buffer,
      originalFileName: file.originalname,
      mimeType: file.mimetype,
    });

    const fileSha256 = createHash('sha256').update(file.buffer).digest('hex');
    const storageKey = await this.storage.saveFile(
      userId,
      validated.extension,
      file.buffer,
    );

    const localRawText = await this.extractLocalText(
      file.buffer,
      validated.mimeType,
    );

    let parsedJson: ParsedResume | null = null;
    let extractedRawText = localRawText;
    let extractionStatus: ExtractionStatus = 'SKIPPED_NO_API_KEY';
    let extractionError: string | null = null;

    const activeParser = this.resolveParser();
    if (activeParser) {
      try {
        const result = await activeParser.parseFile({
          buffer: file.buffer,
          mimeType: validated.mimeType,
          originalFileName: validated.originalFileName,
        });
        parsedJson = result.parsed;
        extractedRawText = result.rawText || localRawText;
        extractionStatus = 'EXTRACTED';
      } catch (error) {
        extractionStatus = 'FAILED';
        extractionError =
          error instanceof Error ? error.message : 'Falha na extração com Gemini';
        logger.warn(
          { userId, err: error },
          'Gemini resume extraction failed; file stored for manual edit or reparse',
        );
      }
    }

    let created;
    try {
      created = await prisma.$transaction(async (tx) => {
        if ('$queryRaw' in tx && typeof tx.$queryRaw === 'function') {
          await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
        }

        const aggregate = await tx.resume.aggregate({
          where: { userId },
          _max: { version: true },
        });
        const nextVersion = (aggregate._max.version ?? 0) + 1;

        await tx.resume.updateMany({
          where: { userId, isActive: true },
          data: { isActive: false },
        });

        return tx.resume.create({
          data: {
            userId,
            version: nextVersion,
            originalFileName: validated.originalFileName,
            mimeType: validated.mimeType,
            fileSizeBytes: validated.fileSizeBytes,
            fileSha256,
            storageKey,
            extractedRawText,
            parsedJson: parsedJson
              ? (parsedJson as unknown as Prisma.InputJsonValue)
              : Prisma.JsonNull,
            isActive: true,
          },
        });
      });
    } catch (error) {
      await this.storage.deleteFile(storageKey).catch(() => undefined);
      throw error;
    }

    return {
      resume: this.toPublicResume(created),
      extractionStatus,
      extractionError,
    };
  }

  async listResumes(userId: string) {
    const resumes = await prisma.resume.findMany({
      where: { userId, deletedAt: null },
      orderBy: { version: 'desc' },
    });
    return resumes.map((item) => this.toPublicResume(item));
  }

  async getResume(userId: string, resumeId: string) {
    const resume = await prisma.resume.findFirst({
      where: { id: resumeId, userId, deletedAt: null },
    });
    if (!resume) {
      throw new NotFoundException('Currículo não encontrado');
    }
    return this.toPublicResume(resume);
  }

  async activateResume(userId: string, resumeId: string) {
    const updated = await prisma.$transaction(async (tx) => {
      const target = await tx.resume.findFirst({
        where: { id: resumeId, userId, deletedAt: null },
      });
      if (!target) {
        throw new NotFoundException('Currículo não encontrado');
      }

      await tx.resume.updateMany({
        where: { userId, isActive: true },
        data: { isActive: false },
      });

      return tx.resume.update({
        where: { id: target.id },
        data: { isActive: true },
      });
    });

    return this.toPublicResume(updated);
  }

  async reparseResume(userId: string, resumeId: string) {
    const resume = await prisma.resume.findFirst({
      where: { id: resumeId, userId, deletedAt: null },
    });
    if (!resume) {
      throw new NotFoundException('Currículo não encontrado');
    }

    const activeParser = this.resolveParser();
    if (!activeParser) {
      throw new BadRequestException(
        'GEMINI_API_KEY não configurada para reprocessamento',
      );
    }

    const buffer = await this.storage.readFile(resume.storageKey);
    let result;
    try {
      result = await activeParser.parseFile({
        buffer,
        mimeType: resume.mimeType,
        originalFileName: resume.originalFileName,
      });
    } catch (error) {
      if (error instanceof ResumeParseValidationError) {
        throw new UnprocessableEntityException(error.message);
      }
      throw new BadGatewayException('Falha ao reprocessar currículo com Gemini');
    }

    const updated = await prisma.resume.update({
      where: { id: resume.id },
      data: {
        parsedJson: result.parsed as unknown as Prisma.InputJsonValue,
        extractedRawText: result.rawText || resume.extractedRawText,
        confirmedAt: null,
      },
    });

    return {
      resume: this.toPublicResume(updated),
      extractionStatus: 'EXTRACTED' as const,
      model: result.model,
    };
  }

  async updateExtractedData(
    userId: string,
    resumeId: string,
    parsedData: ParsedResume,
  ) {
    const resume = await prisma.resume.findFirst({
      where: { id: resumeId, userId, deletedAt: null },
    });
    if (!resume) {
      throw new NotFoundException('Currículo não encontrado');
    }

    const updated = await prisma.resume.update({
      where: { id: resume.id },
      data: {
        parsedJson: parsedData as unknown as Prisma.InputJsonValue,
        confirmedAt: null,
      },
    });

    return this.toPublicResume(updated);
  }

  async confirmResume(
    userId: string,
    resumeId: string,
    input?: ConfirmResumeInput,
  ) {
    const resume = await prisma.resume.findFirst({
      where: { id: resumeId, userId, deletedAt: null },
    });
    if (!resume) {
      throw new NotFoundException('Currículo não encontrado');
    }

    const candidateData = input?.parsedData ?? resume.parsedJson;
    if (!candidateData) {
      throw new BadRequestException(
        'Currículo não possui dados estruturados para confirmar',
      );
    }

    const validated = parsedResumeSchema.safeParse(candidateData);
    if (!validated.success) {
      throw new BadRequestException('Dados do currículo inválidos para confirmação');
    }

    const parsed = validated.data;
    const dataSource = input?.parsedData ? 'MANUAL' : 'EXTRACTED';
    const now = new Date();

    const confirmed = await prisma.$transaction(async (tx) => {
      const profile = await tx.professionalProfile.findUnique({
        where: { userId },
        select: { id: true },
      });

      if (!profile) {
        throw new NotFoundException('Perfil profissional não encontrado');
      }

      // RN012: Never alter salaryMin, salaryMax, or seniorityLevels during resume confirmation.
      await tx.professionalProfile.update({
        where: { id: profile.id },
        data: {
          ...(parsed.headline !== null ? { headline: parsed.headline } : {}),
          ...(parsed.summary !== null ? { summary: parsed.summary } : {}),
          ...(parsed.location !== null ? { location: parsed.location } : {}),
          languages: parsed.languages as unknown as Prisma.InputJsonValue,
          confirmedAt: now,
        },
      });

      await tx.experience.deleteMany({ where: { profileId: profile.id } });
      if (parsed.experiences.length > 0) {
        await tx.experience.createMany({
          data: parsed.experiences.map((exp) => ({
            profileId: profile.id,
            company: exp.company,
            role: exp.role,
            startDate: parseOptionalDate(exp.startDate),
            endDate: parseOptionalDate(exp.endDate),
            isCurrent: exp.isCurrent,
            description: exp.description,
            source: dataSource,
            isConfirmed: true,
          })),
        });
      }

      await tx.skill.deleteMany({ where: { profileId: profile.id } });
      if (parsed.skills.length > 0) {
        const uniqueSkills = new Map<string, (typeof parsed.skills)[number]>();
        for (const skill of parsed.skills) {
          uniqueSkills.set(skill.name.toLowerCase(), skill);
        }
        await tx.skill.createMany({
          data: Array.from(uniqueSkills.values()).map((skill) => ({
            profileId: profile.id,
            name: skill.name,
            category: skill.category,
            level: skill.level,
            source: dataSource,
            isConfirmed: true,
          })),
        });
      }

      await tx.education.deleteMany({ where: { profileId: profile.id } });
      if (parsed.education.length > 0) {
        await tx.education.createMany({
          data: parsed.education.map((edu) => ({
            profileId: profile.id,
            institution: edu.institution,
            degree: edu.degree,
            fieldOfStudy: edu.fieldOfStudy,
            startDate: parseOptionalDate(edu.startDate),
            endDate: parseOptionalDate(edu.endDate),
            source: dataSource,
            isConfirmed: true,
          })),
        });
      }

      await tx.certification.deleteMany({ where: { profileId: profile.id } });
      if (parsed.certifications.length > 0) {
        await tx.certification.createMany({
          data: parsed.certifications.map((cert) => ({
            profileId: profile.id,
            name: cert.name,
            issuer: cert.issuer,
            issuedAt: parseOptionalDate(cert.issuedAt),
            expiresAt: parseOptionalDate(cert.expiresAt),
            credentialUrl: cert.credentialUrl,
            source: dataSource,
            isConfirmed: true,
          })),
        });
      }

      await tx.resume.updateMany({
        where: { userId, isActive: true },
        data: { isActive: false },
      });

      return tx.resume.update({
        where: { id: resume.id },
        data: {
          parsedJson: parsed as unknown as Prisma.InputJsonValue,
          confirmedAt: now,
          isActive: true,
        },
      });
    });

    return this.toPublicResume(confirmed);
  }

  async getSignedDownloadUrl(userId: string, resumeId: string) {
    const resume = await prisma.resume.findFirst({
      where: { id: resumeId, userId, deletedAt: null },
      select: { id: true },
    });
    if (!resume) {
      throw new NotFoundException('Currículo não encontrado');
    }

    const ttlSeconds = 300;
    const token = this.storage.createDownloadToken(resume.id, userId, ttlSeconds);
    return {
      url: `/resumes/${resume.id}/download?token=${encodeURIComponent(token)}`,
      expiresInSeconds: ttlSeconds,
    };
  }

  async downloadResume(
    resumeId: string,
    authUserId?: string,
    signedToken?: string,
  ): Promise<{ buffer: Buffer; mimeType: string; originalFileName: string }> {
    let targetUserId: string | undefined;

    if (signedToken !== undefined) {
      const payload = this.storage.verifyDownloadToken(signedToken);
      if (!payload || payload.resumeId !== resumeId) {
        throw new UnauthorizedException('Token de download inválido ou expirado');
      }
      targetUserId = payload.userId;
    } else {
      targetUserId = authUserId;
    }

    if (!targetUserId) {
      throw new UnauthorizedException('Autenticação obrigatória para download');
    }

    const resume = await prisma.resume.findFirst({
      where: { id: resumeId, userId: targetUserId, deletedAt: null },
    });

    if (!resume) {
      throw new NotFoundException('Currículo não encontrado');
    }

    const buffer = await this.storage.readFile(resume.storageKey);
    return {
      buffer,
      mimeType: resume.mimeType,
      originalFileName: resume.originalFileName,
    };
  }

  async softDeleteResume(userId: string, resumeId: string): Promise<void> {
    await prisma.$transaction(async (tx) => {
      const resume = await tx.resume.findFirst({
        where: { id: resumeId, userId, deletedAt: null },
      });
      if (!resume) {
        throw new NotFoundException('Currículo não encontrado');
      }

      await tx.resume.update({
        where: { id: resume.id },
        data: {
          deletedAt: new Date(),
          isActive: false,
        },
      });

      if (resume.isActive) {
        const previousLatest = await tx.resume.findFirst({
          where: { userId, deletedAt: null },
          orderBy: { version: 'desc' },
          select: { id: true },
        });
        if (previousLatest) {
          await tx.resume.update({
            where: { id: previousLatest.id },
            data: { isActive: true },
          });
        }
      }
    });
  }
}
