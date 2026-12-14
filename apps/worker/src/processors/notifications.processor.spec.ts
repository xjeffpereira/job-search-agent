import pino from 'pino';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '@job-search/database';
import { processNotificationJob } from './notifications.processor';

describe('NotificationsProcessor', () => {
  const logger = pino({ enabled: false });

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('marks emailStatus as FAILED without throwing when email delivery fails', async () => {
    vi.spyOn(prisma.notification, 'findFirst').mockResolvedValueOnce({
      id: 'notif-1',
      userId: 'user-1',
      type: 'APPLICATION_SUBMITTED',
      title: 'Candidatura enviada',
      body: 'Sua candidatura foi enviada.',
      user: { email: 'user@test.local', name: 'Maria' },
    } as never);
    vi.spyOn(prisma.notificationConfig, 'findUnique').mockResolvedValueOnce({
      emailEnabled: true,
    } as never);
    const updateSpy = vi
      .spyOn(prisma.notification, 'update')
      .mockResolvedValueOnce({} as never);

    const res = await processNotificationJob(
      { notificationId: 'notif-1', userId: 'user-1' },
      logger,
      async () => {
        throw new Error('SMTP connection timeout');
      },
    );

    expect(res).toEqual({ emailStatus: 'FAILED' });
    expect(updateSpy).toHaveBeenCalledWith({
      where: { id: 'notif-1' },
      data: {
        emailStatus: 'FAILED',
        emailError: 'SMTP connection timeout',
      },
    });
  });

  it('marks emailStatus as SENT when email sender succeeds', async () => {
    vi.spyOn(prisma.notification, 'findFirst').mockResolvedValueOnce({
      id: 'notif-2',
      userId: 'user-1',
      type: 'PENDING_APPROVAL',
      title: 'Candidatura pendente',
      body: 'Revise e aprove.',
      user: { email: 'user@test.local', name: 'Maria' },
    } as never);
    vi.spyOn(prisma.notificationConfig, 'findUnique').mockResolvedValueOnce({
      emailEnabled: true,
    } as never);
    const updateSpy = vi
      .spyOn(prisma.notification, 'update')
      .mockResolvedValueOnce({} as never);

    const res = await processNotificationJob(
      { notificationId: 'notif-2', userId: 'user-1' },
      logger,
      async () => undefined,
    );

    expect(res).toEqual({ emailStatus: 'SENT' });
    expect(updateSpy).toHaveBeenCalledWith({
      where: { id: 'notif-2' },
      data: {
        emailStatus: 'SENT',
        emailError: null,
      },
    });
  });
});
