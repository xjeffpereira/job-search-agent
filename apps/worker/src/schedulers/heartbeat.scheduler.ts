import type Redis from 'ioredis';
import type { Logger } from 'pino';

export const WORKER_HEARTBEAT_KEY = 'worker:heartbeat';
const HEARTBEAT_TTL_SECONDS = 15;
const HEARTBEAT_INTERVAL_MS = 5000;

export function startHeartbeatScheduler(
  redis: Redis,
  logger: Logger,
): () => Promise<void> {
  const publish = async () => {
    await redis.set(
      WORKER_HEARTBEAT_KEY,
      new Date().toISOString(),
      'EX',
      HEARTBEAT_TTL_SECONDS,
    );
  };

  void publish().catch((err) => {
    logger.error({ err }, 'Failed to publish initial worker heartbeat');
  });

  const timer = setInterval(() => {
    void publish().catch((err) => {
      logger.error({ err }, 'Failed to renew worker heartbeat');
    });
  }, HEARTBEAT_INTERVAL_MS);

  return async () => {
    clearInterval(timer);
    await redis.del(WORKER_HEARTBEAT_KEY).catch(() => undefined);
  };
}
