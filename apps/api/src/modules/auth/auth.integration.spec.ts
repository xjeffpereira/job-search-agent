import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prisma } from '@job-search/database';
import { AppModule } from '../../app.module';
import { AuthService } from './auth.service';

describe('Auth and User Isolation HTTP Integration', () => {
  let app: INestApplication;
  let baseUrl = '';
  const suffix = randomUUID().slice(0, 8);
  const emailA = `auth-a-${suffix}@test.local`;
  const emailB = `auth-b-${suffix}@test.local`;
  let userAId = '';
  let userBId = '';

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = 'integration-test-secret';
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    await app.listen(0);
    const address = app.getHttpServer().address();
    const port = typeof address === 'object' && address ? address.port : 3099;
    baseUrl = `http://127.0.0.1:${port}`;
  });

  afterAll(async () => {
    const ids = [userAId, userBId].filter(Boolean);
    if (ids.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: ids } } });
    }
    if (app) {
      await app.close();
    }
    await prisma.$disconnect();
  });

  it('executes register, cookie login, user isolation, password change revocation, recovery and logout', async () => {
    // 1. Register User A (cookie only, no accessToken in JSON body)
    const regARes = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'Usuário A',
        email: emailA,
        password: 'PasswordA123!',
        acceptLgpdConsent: true,
        acceptAiDisclosure: true,
      }),
    });
    expect(regARes.status).toBe(201);
    const regAData = (await regARes.json()) as {
      user: { id: string; email: string };
      accessToken?: string;
    };
    expect(regAData.accessToken).toBeUndefined();
    userAId = regAData.user.id;
    const setCookieA = regARes.headers.get('set-cookie') ?? '';
    expect(setCookieA).toContain('job_agent_session=');
    expect(setCookieA).toContain('HttpOnly');
    const cookieA = setCookieA.split(';')[0];

    // Verify default SearchConfig and 6 JobSources were created for registered user
    const [searchCount, sourceCount] = await Promise.all([
      prisma.searchConfig.count({ where: { userId: userAId } }),
      prisma.jobSource.count({ where: { userId: userAId } }),
    ]);
    expect(searchCount).toBe(1);
    expect(sourceCount).toBe(6);

    // 2. Register User B
    const regBRes = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'Usuário B',
        email: emailB,
        password: 'PasswordB123!',
        acceptLgpdConsent: true,
        acceptAiDisclosure: true,
      }),
    });
    expect(regBRes.status).toBe(201);
    const regBData = (await regBRes.json()) as {
      user: { id: string };
      accessToken?: string;
    };
    expect(regBData.accessToken).toBeUndefined();
    userBId = regBData.user.id;
    const cookieB = (regBRes.headers.get('set-cookie') ?? '').split(';')[0];

    // 3. Unauthenticated request is rejected
    const unauthMe = await fetch(`${baseUrl}/auth/me`);
    expect(unauthMe.status).toBe(401);

    // 4. User A updates own professional profile; User B remains isolated
    const patchProfileA = await fetch(`${baseUrl}/profiles/me`, {
      method: 'PATCH',
      headers: {
        'content-type': 'application/json',
        cookie: cookieA,
      },
      body: JSON.stringify({
        headline: 'Product Owner Exclusivo A',
        salaryMin: 7000,
        salaryMax: 9000,
      }),
    });
    expect(patchProfileA.status).toBe(200);

    const getProfileB = await fetch(`${baseUrl}/profiles/me`, {
      headers: { cookie: cookieB },
    });
    expect(getProfileB.status).toBe(200);
    const profileBData = (await getProfileB.json()) as {
      userId: string;
      headline: string | null;
    };
    expect(profileBData.userId).toBe(userBId);
    expect(profileBData.headline).toBeNull();

    // 5. Change password for User A revokes previous cookie session
    const changePwRes = await fetch(`${baseUrl}/auth/password`, {
      method: 'PATCH',
      headers: {
        'content-type': 'application/json',
        cookie: cookieA,
      },
      body: JSON.stringify({
        currentPassword: 'PasswordA123!',
        newPassword: 'PasswordA456!',
      }),
    });
    expect(changePwRes.status).toBe(200);

    const revokedMe = await fetch(`${baseUrl}/auth/me`, {
      headers: { cookie: cookieA },
    });
    expect(revokedMe.status).toBe(401);

    // 6. Password recovery flow (HTTP endpoint never leaks token)
    const httpRecoveryRes = await fetch(`${baseUrl}/auth/recovery/request`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: emailA }),
    });
    expect(httpRecoveryRes.status).toBe(200);
    const httpRecoveryBody = (await httpRecoveryRes.json()) as Record<string, unknown>;
    expect(httpRecoveryBody.devTokenPreview).toBeUndefined();

    const authService = app.get(AuthService);
    const recoveryReq = await authService.requestPasswordRecovery({ email: emailA });
    const rawToken = recoveryReq.devTokenPreview!;
    expect(rawToken).toBeTruthy();

    const resetRes = await fetch(`${baseUrl}/auth/recovery/reset`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        token: rawToken,
        newPassword: 'PasswordA789!',
      }),
    });
    expect(resetRes.status).toBe(200);

    // 7. Login with recovered password & logout
    const loginRes = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: emailA,
        password: 'PasswordA789!',
      }),
    });
    expect(loginRes.status).toBe(200);
    const loginData = (await loginRes.json()) as { accessToken?: string };
    expect(loginData.accessToken).toBeUndefined();
    const loginCookie = (loginRes.headers.get('set-cookie') ?? '').split(';')[0];
    expect(loginCookie).toContain('job_agent_session=');

    const logoutRes = await fetch(`${baseUrl}/auth/logout`, {
      method: 'POST',
      headers: { cookie: loginCookie },
    });
    expect(logoutRes.status).toBe(200);

    const postLogoutMe = await fetch(`${baseUrl}/auth/me`, {
      headers: { cookie: loginCookie },
    });
    expect(postLogoutMe.status).toBe(401);
  });
});
