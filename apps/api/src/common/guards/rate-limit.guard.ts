import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { RedisService } from '../redis.service';

export interface RateLimitOptions {
  max: number;
  windowSeconds: number;
  keyPrefix: string;
}

export const RATE_LIMIT_META_KEY = 'rate_limit_options';

export const RateLimit = (options: RateLimitOptions) =>
  SetMetadata(RATE_LIMIT_META_KEY, options);

interface MemoryBucket {
  count: number;
  expiresAt: number;
}

@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly fallbackBuckets = new Map<string, MemoryBucket>();

  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(RedisService) private readonly redisService: RedisService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const options = this.reflector.getAllAndOverride<RateLimitOptions | undefined>(
      RATE_LIMIT_META_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!options) {
      return true;
    }

    const request = context.switchToHttp().getRequest<Request>();
    const ip = request.ip || request.socket.remoteAddress || 'unknown';
    const key = `ratelimit:${options.keyPrefix}:${ip}`;

    let count = await this.redisService.incrementRateLimit(
      key,
      options.windowSeconds,
    );

    if (count === null) {
      count = this.incrementMemoryBucket(key, options.windowSeconds);
    }

    if (count > options.max) {
      throw new HttpException(
        'Muitas tentativas. Aguarde alguns minutos antes de tentar novamente.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    return true;
  }

  private incrementMemoryBucket(key: string, windowSeconds: number): number {
    const now = Date.now();
    if (this.fallbackBuckets.size > 1000) {
      for (const [bucketKey, bucket] of this.fallbackBuckets.entries()) {
        if (bucket.expiresAt <= now) {
          this.fallbackBuckets.delete(bucketKey);
        }
      }
    }

    const existing = this.fallbackBuckets.get(key);
    if (!existing || existing.expiresAt <= now) {
      this.fallbackBuckets.set(key, {
        count: 1,
        expiresAt: now + windowSeconds * 1000,
      });
      return 1;
    }
    existing.count += 1;
    return existing.count;
  }
}
