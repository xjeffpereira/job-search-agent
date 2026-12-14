import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { config as loadEnv } from 'dotenv';
import cookieParser from 'cookie-parser';
import type { NextFunction, Request, Response } from 'express';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { logger } from './common/logger';

const rootEnvPath = resolve(__dirname, '../../../.env');
if (existsSync(rootEnvPath)) {
  loadEnv({ path: rootEnvPath });
}

async function bootstrap(): Promise<void> {
  if (
    process.env.NODE_ENV === 'production' &&
    (!process.env.JWT_SECRET || process.env.JWT_SECRET === 'replace_with_secure_secret')
  ) {
    throw new Error('JWT_SECRET must be configured with a secure secret in production');
  }

  const app = await NestFactory.create(AppModule, {
    logger: ['error', 'warn', 'log'],
  });

  const expressInstance = app.getHttpAdapter().getInstance() as {
    disable?: (setting: string) => void;
  };
  expressInstance.disable?.('x-powered-by');

  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader(
      'Permissions-Policy',
      'camera=(), microphone=(), geolocation=()',
    );
    next();
  });

  app.use(cookieParser());

  const allowedOrigin = process.env.APP_URL ?? 'http://localhost:3000';
  app.enableCors({
    origin: allowedOrigin,
    credentials: true,
  });

  const apiUrl = process.env.API_URL ?? 'http://localhost:3001';
  const port = Number(new URL(apiUrl).port || 3001);

  await app.listen(port);
  logger.info({ port, allowedOrigin }, 'Job Search API listening');
}

bootstrap().catch((error) => {
  logger.error({ err: error }, 'Failed to start Job Search API');
  process.exit(1);
});
