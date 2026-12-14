import { Inject, Injectable } from '@nestjs/common';
import { checkDatabaseConnection } from '@job-search/database';
import { healthResponseSchema, type HealthResponse } from '@job-search/shared';
import { RedisService } from '../../common/redis.service';

@Injectable()
export class HealthService {
  constructor(@Inject(RedisService) private readonly redisService: RedisService) {}

  async getHealth(): Promise<HealthResponse> {
    const [dbUp, redisUp, workerUp] = await Promise.all([
      checkDatabaseConnection(),
      this.redisService.ping(),
      this.redisService.isWorkerAlive(),
    ]);

    const allUp = dbUp && redisUp && workerUp;

    return healthResponseSchema.parse({
      status: allUp ? 'ok' : 'degraded',
      timestamp: new Date().toISOString(),
      services: {
        api: 'up',
        database: dbUp ? 'up' : 'down',
        redis: redisUp ? 'up' : 'down',
        worker: workerUp ? 'up' : 'down',
      },
    });
  }
}
