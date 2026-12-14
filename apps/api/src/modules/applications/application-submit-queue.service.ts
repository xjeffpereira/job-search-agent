import {
  Injectable,
  OnModuleDestroy,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Queue } from 'bullmq';
import Redis from 'ioredis';
import { QUEUE_NAMES } from '@job-search/shared';

@Injectable()
export class ApplicationSubmitQueueService implements OnModuleDestroy {
  private readonly redis: Redis;
  private readonly queue: Queue<{ userId: string; applicationId: string }>;

  constructor() {
    this.redis = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379', {
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
    });
    this.redis.on('error', () => undefined);
    this.queue = new Queue(QUEUE_NAMES.APPLICATION_SUBMIT, {
      connection: this.redis,
    });
  }

  async enqueueSubmission(userId: string, applicationId: string) {
    try {
      const existing = await this.queue.getJob(`submit:${applicationId}`);
      if (existing) {
        const state = await existing.getState();
        if (state === 'active' || state === 'waiting' || state === 'delayed') {
          return { jobId: existing.id ?? `submit:${applicationId}`, deduplicated: true };
        }
      }

      const job = await this.queue.add(
        'submit-application',
        { userId, applicationId },
        {
          jobId: `submit:${applicationId}`,
          attempts: 1, // RN009/RN010: never auto-retry inconclusive submissions
          removeOnComplete: 50,
          removeOnFail: 50,
        },
      );
      return { jobId: job.id ?? `submit:${applicationId}`, deduplicated: false };
    } catch {
      throw new ServiceUnavailableException(
        'Fila de envio indisponível no momento (Redis offline)',
      );
    }
  }

  async onModuleDestroy() {
    await this.queue.close().catch(() => undefined);
    await this.redis.quit().catch(() => undefined);
  }
}
