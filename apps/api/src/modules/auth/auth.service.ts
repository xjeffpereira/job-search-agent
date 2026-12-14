import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import jwt from 'jsonwebtoken';
import { Prisma, prisma } from '@job-search/database';
import { DEFAULT_SOURCE_CAPABILITIES } from '@job-search/integrations';
import type {
  ChangePasswordInput,
  LoginInput,
  PublicUser,
  RegisterInput,
  RequestRecoveryInput,
  ResetRecoveryInput,
} from '@job-search/shared';
import {
  generateOpaqueToken,
  hashOpaqueToken,
  hashPassword,
  verifyPassword,
} from '@job-search/shared/server';
import { logger } from '../../common/logger';
import type { AuthenticatedUser } from './decorators/current-user.decorator';

export const SESSION_COOKIE_NAME = 'job_agent_session';
const TOKEN_EXPIRATION_SECONDS = 60 * 60 * 24 * 7; // 7 days
const RECOVERY_TTL_MS = 15 * 60 * 1000; // 15 minutes

interface JwtPayload {
  sub: string;
  email: string;
  tokenVersion: number;
}

@Injectable()
export class AuthService {
  private getJwtSecret(): string {
    const secret = process.env.JWT_SECRET;
    if (!secret || (process.env.NODE_ENV === 'production' && secret === 'replace_with_secure_secret')) {
      throw new Error('JWT_SECRET must be configured with a secure value');
    }
    return secret;
  }

  private toPublicUser(user: {
    id: string;
    email: string;
    name: string;
    lgpdConsentAt: Date | null;
    aiDataDisclosureAcceptedAt: Date | null;
    createdAt: Date;
  }): PublicUser {
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      lgpdConsentAt: user.lgpdConsentAt ? user.lgpdConsentAt.toISOString() : null,
      aiDataDisclosureAcceptedAt: user.aiDataDisclosureAcceptedAt
        ? user.aiDataDisclosureAcceptedAt.toISOString()
        : null,
      createdAt: user.createdAt.toISOString(),
    };
  }

  private signToken(user: { id: string; email: string; tokenVersion: number }): string {
    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      tokenVersion: user.tokenVersion,
    };
    return jwt.sign(payload, this.getJwtSecret(), {
      expiresIn: TOKEN_EXPIRATION_SECONDS,
    });
  }

  async register(input: RegisterInput): Promise<{ user: PublicUser; accessToken: string }> {
    const existing = await prisma.user.findUnique({
      where: { email: input.email },
      select: { id: true },
    });

    if (existing) {
      throw new ConflictException('E-mail já cadastrado');
    }

    const now = new Date();
    const passwordHash = await hashPassword(input.password);

    let created;
    try {
      created = await prisma.user.create({
        data: {
          email: input.email,
          name: input.name,
          passwordHash,
          lgpdConsentAt: now,
          aiDataDisclosureAcceptedAt: now,
          professionalProfile: {
            create: {
              targetRoles: [
                'Product Owner',
                'Business Analyst',
                'Analista de Requisitos',
                'Analista de Sistemas',
              ],
              seniorityLevels: ['JUNIOR', 'PLENO'],
              workModalities: ['REMOTE'],
              contractTypes: ['CLT', 'PJ'],
              salaryMin: 6353,
              salaryMax: 8453,
              currency: 'BRL',
              location: 'Brasil',
              languages: [{ name: 'Português', level: 'Nativo' }],
            },
          },
          searchConfigs: {
            create: {
              name: 'Busca Principal MVP',
              roles: [
                'Product Owner',
                'Business Analyst',
                'Analista de Requisitos',
                'Analista de Sistemas',
              ],
              keywords: ['Scrum', 'Requisitos', 'Produto'],
              excludedKeywords: [],
              seniorities: ['JUNIOR', 'PLENO'],
              modalities: ['REMOTE'],
              contractTypes: ['CLT', 'PJ'],
              salaryMin: 6353,
              salaryMax: 8453,
              location: 'Brasil',
              language: 'Português',
              minCompatibilityScore: 75,
              intervalMinutes: 120,
              isActive: true,
              isPaused: false,
            },
          },
          jobSources: {
            create: DEFAULT_SOURCE_CAPABILITIES.map((cap) => ({
              provider: cap.provider,
              displayName: cap.displayName,
              tier: cap.tier,
              integrationMethod: cap.integrationMethod,
              searchAvailable: cap.searchAvailable,
              applyMode: cap.applyMode,
              requiresAuth: cap.requiresAuth,
              limitations: cap.limitations,
              isEnabled: cap.tier === 'TIER_1_AUTHORIZED',
            })),
          },
          notificationConfig: {
            create: {},
          },
          automationConfig: {
            create: {},
          },
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('E-mail já cadastrado');
      }
      throw error;
    }

    const accessToken = this.signToken(created);
    return { user: this.toPublicUser(created), accessToken };
  }

  async login(input: LoginInput): Promise<{ user: PublicUser; accessToken: string }> {
    const user = await prisma.user.findUnique({
      where: { email: input.email },
    });

    if (!user || user.deletedAt) {
      throw new UnauthorizedException('Credenciais inválidas');
    }

    const valid = await verifyPassword(input.password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException('Credenciais inválidas');
    }

    const accessToken = this.signToken(user);
    return { user: this.toPublicUser(user), accessToken };
  }

  async logout(userId: string): Promise<void> {
    await prisma.user.update({
      where: { id: userId },
      data: { tokenVersion: { increment: 1 } },
    });
  }

  async getMe(userId: string): Promise<PublicUser> {
    const user = await prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
    });

    if (!user) {
      throw new UnauthorizedException('Usuário não encontrado');
    }

    return this.toPublicUser(user);
  }

  async changePassword(userId: string, input: ChangePasswordInput): Promise<void> {
    const user = await prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
    });

    if (!user) {
      throw new UnauthorizedException('Usuário não encontrado');
    }

    const matches = await verifyPassword(input.currentPassword, user.passwordHash);
    if (!matches) {
      throw new UnauthorizedException('Senha atual incorreta');
    }

    const newHash = await hashPassword(input.newPassword);
    await prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: newHash,
        tokenVersion: { increment: 1 },
      },
    });
  }

  async requestPasswordRecovery(
    input: RequestRecoveryInput,
  ): Promise<{ message: string; devTokenPreview?: string }> {
    const user = await prisma.user.findUnique({
      where: { email: input.email },
    });

    if (user && !user.deletedAt) {
      const { rawToken, tokenHash } = generateOpaqueToken();
      await prisma.user.update({
        where: { id: user.id },
        data: {
          passwordResetTokenHash: tokenHash,
          passwordResetExpiresAt: new Date(Date.now() + RECOVERY_TTL_MS),
        },
      });

      logger.info(
        { userId: user.id },
        'Password recovery token generated (stored hashed with 15m TTL)',
      );

      if (process.env.NODE_ENV === 'test') {
        return {
          message: 'Se o e-mail existir, as instruções de recuperação foram registradas.',
          devTokenPreview: rawToken,
        };
      }
    }

    return {
      message: 'Se o e-mail existir, as instruções de recuperação foram registradas.',
    };
  }

  async resetPassword(input: ResetRecoveryInput): Promise<void> {
    const tokenHash = hashOpaqueToken(input.token);
    const user = await prisma.user.findFirst({
      where: {
        passwordResetTokenHash: tokenHash,
        passwordResetExpiresAt: { gt: new Date() },
        deletedAt: null,
      },
    });

    if (!user) {
      throw new BadRequestException('Token de recuperação inválido ou expirado');
    }

    const passwordHash = await hashPassword(input.newPassword);
    await prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash,
        tokenVersion: { increment: 1 },
        passwordResetTokenHash: null,
        passwordResetExpiresAt: null,
      },
    });
  }

  async verifyAccessToken(token: string): Promise<AuthenticatedUser | null> {
    try {
      const decoded = jwt.verify(token, this.getJwtSecret()) as JwtPayload;
      if (!decoded?.sub || typeof decoded.tokenVersion !== 'number') {
        return null;
      }

      const user = await prisma.user.findFirst({
        where: { id: decoded.sub, deletedAt: null },
        select: { id: true, email: true, name: true, tokenVersion: true },
      });

      if (!user || user.tokenVersion !== decoded.tokenVersion) {
        return null;
      }

      return user;
    } catch {
      return null;
    }
  }
}
