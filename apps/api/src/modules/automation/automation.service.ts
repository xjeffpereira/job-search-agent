import { Injectable } from '@nestjs/common';
import { prisma } from '@job-search/database';
import type { UpdateAutomationConfigInput } from '@job-search/shared';

@Injectable()
export class AutomationService {
  async getConfig(userId: string) {
    const existing = await prisma.automationConfig.findUnique({
      where: { userId },
    });
    if (existing) {
      return existing;
    }
    return prisma.automationConfig.create({
      data: {
        userId,
        automationEnabled: false,
        isPaused: false,
        defaultMode: 'BROWSER_ASSISTED',
        maxApplicationsPerDay: 5,
      },
    });
  }

  async updateConfig(userId: string, input: UpdateAutomationConfigInput) {
    await this.getConfig(userId);
    return prisma.automationConfig.update({
      where: { userId },
      data: {
        ...(input.automationEnabled !== undefined
          ? { automationEnabled: input.automationEnabled }
          : {}),
        ...(input.isPaused !== undefined ? { isPaused: input.isPaused } : {}),
        ...(input.defaultMode !== undefined
          ? { defaultMode: input.defaultMode }
          : {}),
        ...(input.maxApplicationsPerDay !== undefined
          ? { maxApplicationsPerDay: input.maxApplicationsPerDay }
          : {}),
      },
    });
  }

  async listLogs(userId: string, limit = 50) {
    const safeLimit = Math.min(Math.max(limit, 1), 100);
    return prisma.applicationLog.findMany({
      where: {
        application: {
          userId,
          deletedAt: null,
        },
      },
      orderBy: { createdAt: 'desc' },
      take: safeLimit,
      include: {
        application: {
          select: {
            id: true,
            status: true,
            executionMode: true,
            job: {
              select: {
                id: true,
                title: true,
                company: true,
              },
            },
          },
        },
      },
    });
  }
}
