import { Injectable, OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';

export const WORKER_HEARTBEAT_KEY = 'worker:heartbeat';

const RATE_LIMIT_LUA = `
local current = redis.call("INCR", KEYS[1])
if current == 1 or redis.call("TTL", KEYS[1]) < 0 then
  redis.call("EXPIRE", KEYS[1], ARGV[1])
end
return current
`;

@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly client: Redis;

  constructor() {
    const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379';
    this.client = new Redis(redisUrl, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      enableReadyCheck: true,
    });
  }

  async ping(): Promise<boolean> {
    try {
      const response = await this.client.ping();
      return response === 'PONG';
    } catch {
      return false;
    }
  }

  async isWorkerAlive(): Promise<boolean> {
    try {
      const value = await this.client.get(WORKER_HEARTBEAT_KEY);
      return Boolean(value);
    } catch {
      return false;
    }
  }

  async incrementRateLimit(
    key: string,
    windowSeconds: number,
  ): Promise<number | null> {
    try {
      const result = await this.client.eval(
        RATE_LIMIT_LUA,
        1,
        key,
        String(windowSeconds),
      );
      return Number(result);
    } catch {
      return null;
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.client.quit().catch(() => undefined);
  }
}
