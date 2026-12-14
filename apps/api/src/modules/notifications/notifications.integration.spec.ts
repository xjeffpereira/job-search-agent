import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import Redis from 'ioredis';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createNotificationRecord, prisma } from '@job-search/database';
import { AppModule } from '../../app.module';

describe('Notifications HTTP Integration', () => {
  let app: INestApplication;
  let baseUrl = '';
  const suffix = randomUUID().slice(0, 8);
  const email = `notif-${suffix}@test.local`;
  let userId = '';

  beforeAll(async () => {
    const redis = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379');
    const keys = await redis.keys('ratelimit:*');
    if (keys.length > 0) {
      await redis.del(...keys);
    }
    await redis.quit();

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    await app.listen(0);
    const addr = app.getHttpServer().address();
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    const redis = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379');
    const keys = await redis.keys('ratelimit:*');
    if (keys.length > 0) {
      await redis.del(...keys);
    }
    await redis.quit();

    if (userId) {
      await prisma.user.delete({ where: { id: userId } }).catch(() => undefined);
    }
    if (app) {
      await app.close();
    }
  });

  it('lists notifications, marks read/all-read, and updates notification preferences', async () => {
    const regRes = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'Notif User',
        email,
        password: 'StrongPassword123!',
        acceptLgpdConsent: true,
        acceptAiDisclosure: true,
      }),
    });
    expect(regRes.status).toBe(201);
    const regBody = (await regRes.json()) as { user: { id: string } };
    userId = regBody.user.id;
    const cookie = (regRes.headers.get('set-cookie') ?? '').split(';')[0] ?? '';

    const notif = await createNotificationRecord({
      userId,
      type: 'NEW_COMPATIBLE_JOB',
      title: 'Nova vaga compatível: Product Owner',
      body: 'Score 88% na Acme.',
    });
    expect(notif).not.toBeNull();

    const listRes = await fetch(`${baseUrl}/notifications?unreadOnly=true`, {
      headers: { cookie },
    });
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as {
      items: Array<{ id: string }>;
      unreadCount: number;
    };
    expect(listBody.unreadCount).toBe(1);

    const readRes = await fetch(`${baseUrl}/notifications/${notif?.id}/read`, {
      method: 'PATCH',
      headers: { cookie },
    });
    expect(readRes.status).toBe(200);

    const cfgRes = await fetch(`${baseUrl}/notifications/config`, {
      method: 'PATCH',
      headers: {
        'content-type': 'application/json',
        cookie,
      },
      body: JSON.stringify({
        dailySummaryHour: 18,
        timezone: 'America/Sao_Paulo',
        emailEnabled: false,
      }),
    });
    expect(cfgRes.status).toBe(200);
    const cfgBody = (await cfgRes.json()) as {
      dailySummaryHour: number;
      emailEnabled: boolean;
    };
    expect(cfgBody.dailySummaryHour).toBe(18);
    expect(cfgBody.emailEnabled).toBe(false);
  });
});
