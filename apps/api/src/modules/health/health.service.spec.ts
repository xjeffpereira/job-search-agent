import { describe, expect, it, vi } from 'vitest';
import * as db from '@job-search/database';
import { HealthService } from './health.service';
import type { RedisService } from '../../common/redis.service';

describe('HealthService', () => {
  it('returns status ok when database, redis and worker are up', async () => {
    vi.spyOn(db, 'checkDatabaseConnection').mockResolvedValueOnce(true);
    const mockRedis = {
      ping: vi.fn().mockResolvedValue(true),
      isWorkerAlive: vi.fn().mockResolvedValue(true),
    } as unknown as RedisService;

    const service = new HealthService(mockRedis);
    const result = await service.getHealth();

    expect(result.status).toBe('ok');
    expect(result.services).toEqual({
      api: 'up',
      database: 'up',
      redis: 'up',
      worker: 'up',
    });
  });

  it('returns status degraded when worker or dependencies are down', async () => {
    vi.spyOn(db, 'checkDatabaseConnection').mockResolvedValueOnce(true);
    const mockRedis = {
      ping: vi.fn().mockResolvedValue(true),
      isWorkerAlive: vi.fn().mockResolvedValue(false),
    } as unknown as RedisService;

    const service = new HealthService(mockRedis);
    const result = await service.getHealth();

    expect(result.status).toBe('degraded');
    expect(result.services.worker).toBe('down');
  });
});
