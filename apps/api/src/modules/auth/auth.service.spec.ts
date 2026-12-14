import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BadRequestException,
  ConflictException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma, prisma } from '@job-search/database';
import { hashOpaqueToken, hashPassword } from '@job-search/shared/server';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  let service: AuthService;

  beforeEach(() => {
    process.env.JWT_SECRET = 'unit-test-secret';
    service = new AuthService();
    vi.restoreAllMocks();
  });

  it('rejects duplicate email on register', async () => {
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({
      id: 'existing-id',
    } as never);

    await expect(
      service.register({
        name: 'User',
        email: 'user@test.local',
        password: 'Password123!',
        acceptLgpdConsent: true,
        acceptAiDisclosure: true,
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('converts concurrent P2002 unique constraint errors on register into ConflictException', async () => {
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce(null);
    vi.spyOn(prisma.user, 'create').mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: '6.19.3',
      }),
    );

    await expect(
      service.register({
        name: 'User',
        email: 'race@test.local',
        password: 'Password123!',
        acceptLgpdConsent: true,
        acceptAiDisclosure: true,
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('registers a user and returns a verifiable token', async () => {
    const now = new Date();
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce(null);
    vi.spyOn(prisma.user, 'create').mockResolvedValueOnce({
      id: 'user-1',
      email: 'user@test.local',
      name: 'User',
      tokenVersion: 0,
      lgpdConsentAt: now,
      aiDataDisclosureAcceptedAt: now,
      createdAt: now,
    } as never);

    const result = await service.register({
      name: 'User',
      email: 'user@test.local',
      password: 'Password123!',
      acceptLgpdConsent: true,
      acceptAiDisclosure: true,
    });

    expect(result.user.email).toBe('user@test.local');
    expect(result.accessToken.length).toBeGreaterThan(20);
  });

  it('rejects login with invalid password', async () => {
    const passwordHash = await hashPassword('CorrectPass123!');
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({
      id: 'user-1',
      email: 'user@test.local',
      name: 'User',
      passwordHash,
      tokenVersion: 0,
      deletedAt: null,
    } as never);

    await expect(
      service.login({ email: 'user@test.local', password: 'WrongPassword!' }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('rejects revoked tokens when tokenVersion mismatches', async () => {
    const now = new Date();
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce(null);
    vi.spyOn(prisma.user, 'create').mockResolvedValueOnce({
      id: 'user-1',
      email: 'user@test.local',
      name: 'User',
      tokenVersion: 0,
      lgpdConsentAt: now,
      aiDataDisclosureAcceptedAt: now,
      createdAt: now,
    } as never);

    const { accessToken } = await service.register({
      name: 'User',
      email: 'user@test.local',
      password: 'Password123!',
      acceptLgpdConsent: true,
      acceptAiDisclosure: true,
    });

    vi.spyOn(prisma.user, 'findFirst').mockResolvedValueOnce({
      id: 'user-1',
      email: 'user@test.local',
      name: 'User',
      tokenVersion: 1,
    } as never);

    await expect(service.verifyAccessToken(accessToken)).resolves.toBeNull();
  });

  it('validates recovery token and resets password', async () => {
    const rawToken = 'valid-recovery-token-123456';
    vi.spyOn(prisma.user, 'findFirst').mockResolvedValueOnce({
      id: 'user-1',
      passwordResetTokenHash: hashOpaqueToken(rawToken),
    } as never);
    const updateSpy = vi
      .spyOn(prisma.user, 'update')
      .mockResolvedValueOnce({} as never);

    await service.resetPassword({ token: rawToken, newPassword: 'NewPassword123!' });
    expect(updateSpy).toHaveBeenCalledTimes(1);

    vi.spyOn(prisma.user, 'findFirst').mockResolvedValueOnce(null);
    await expect(
      service.resetPassword({ token: 'invalid-token-123456', newPassword: 'NewPassword123!' }),
    ).rejects.toThrow(BadRequestException);
  });
});
