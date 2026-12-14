import { describe, expect, it, vi } from 'vitest';
import { UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import type { AuthService } from '../auth.service';
import { JwtAuthGuard } from './jwt-auth.guard';

function makeContext(request: Record<string, unknown>): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => request,
    }),
  } as unknown as ExecutionContext;
}

describe('JwtAuthGuard', () => {
  it('throws UnauthorizedException when no cookie or bearer token is present', async () => {
    const authService = { verifyAccessToken: vi.fn() } as unknown as AuthService;
    const guard = new JwtAuthGuard(authService);

    await expect(
      guard.canActivate(makeContext({ cookies: {}, headers: {} })),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('throws UnauthorizedException when token is invalid or revoked', async () => {
    const authService = {
      verifyAccessToken: vi.fn().mockResolvedValue(null),
    } as unknown as AuthService;
    const guard = new JwtAuthGuard(authService);

    await expect(
      guard.canActivate(
        makeContext({
          cookies: { job_agent_session: 'bad-token' },
          headers: {},
        }),
      ),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('injects authenticated user into request when token is valid', async () => {
    const user = {
      id: 'user-1',
      email: 'user@test.local',
      name: 'User',
      tokenVersion: 0,
    };
    const authService = {
      verifyAccessToken: vi.fn().mockResolvedValue(user),
    } as unknown as AuthService;
    const guard = new JwtAuthGuard(authService);
    const request: Record<string, unknown> = {
      cookies: {},
      headers: { authorization: 'Bearer valid-jwt' },
    };

    await expect(guard.canActivate(makeContext(request))).resolves.toBe(true);
    expect(request.user).toEqual(user);
  });
});
