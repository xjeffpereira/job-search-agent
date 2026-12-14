import {
  Injectable,
  OnModuleDestroy,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Queue } from 'bullmq';
import Redis from 'ioredis';
import { QUEUE_NAMES, type SearchJobPayload } from '@job-search/shared';

@Injectable()
export class SearchQueueService implements OnModuleDestroy {
  private readonly redis: Redis;
  private readonly queue: Queue<SearchJobPayload>;

  constructor() {
    const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379';
    this.redis = new Redis(redisUrl, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
    });
    this.queue = new Queue<SearchJobPayload>(QUEUE_NAMES.JOB_SEARCH, {
      connection: this.redis,
    });
  }

  private async ensureConnected(): Promise<void> {
    if (this.redis.status === 'wait') {
      await this.redis.connect();
    }
  }

  async hasPendingJobForConfig(searchConfigId: string): Promise<boolean> {
    try {
      await this.ensureConnected();
      const pending = await this.queue.getJobs(['waiting', 'active', 'delayed']);
      return pending.some((job) => job.data?.searchConfigId === searchConfigId);
    } catch {
      throw new ServiceUnavailableException(
        'Serviço de filas (Redis) indisponível no momento',
      );
    }
  }

  async enqueueSearch(payload: SearchJobPayload): Promise<{
    jobId: string;
    queue: string;
    enqueuedAt: string;
  }> {
    try {
      await this.ensureConnected();
      const job = await this.queue.add(
        `search:${payload.trigger.toLowerCase()}`,
        payload,
        {
          removeOnComplete: 50,
          removeOnFail: 100,
        },
      );

      return {
        jobId: job.id ?? '',
        queue: QUEUE_NAMES.JOB_SEARCH,
        enqueuedAt: payload.requestedAt,
      };
    } catch {
      throw new ServiceUnavailableException(
        'Serviço de filas (Redis) indisponível no momento',
      );
    }
  }

  async removeJob(jobId: string): Promise<void> {
    if (!jobId) {
      return;
    }
    try {
      await this.ensureConnected();
      const job = await this.queue.getJob(jobId);
      if (job) {
        await job.remove();
      }
    } catch {
      // Ignore cleanup errors when Redis is unavailable
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.queue.close().catch(() => undefined);
    await this.redis.quit().catch(() => undefined);
  }
}
