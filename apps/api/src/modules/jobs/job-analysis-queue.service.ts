import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { Queue } from 'bullmq';
import Redis from 'ioredis';
import { QUEUE_NAMES } from '@job-search/shared';

@Injectable()
export class JobAnalysisQueueService implements OnModuleDestroy {
  private readonly redis: Redis;
  private readonly queue: Queue<{ jobId: string; userId: string; requestedAt: string }>;

  constructor() {
    this.redis = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379', {
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
    });
    this.redis.on('error', () => undefined);
    this.queue = new Queue(QUEUE_NAMES.JOB_ANALYSIS, {
      connection: this.redis,
    });
  }

  async enqueueMany(userId: string, jobIds: string[]): Promise<number> {
    let enqueued = 0;
    const requestedAt = new Date().toISOString();
    for (const jobId of jobIds) {
      try {
        await this.queue.add(
          'analyze-job',
          { jobId, userId, requestedAt },
          {
            jobId: `analyze-${jobId}`,
            attempts: 3,
            backoff: { type: 'exponential', delay: 15_000 },
            removeOnComplete: 100,
            removeOnFail: 100,
          },
        );
        enqueued += 1;
      } catch {
        // Non-blocking: job remains stored in DB as NEW if Redis is unavailable
      }
    }
    return enqueued;
  }

  async onModuleDestroy() {
    await this.queue.close().catch(() => undefined);
    await this.redis.quit().catch(() => undefined);
  }
}
