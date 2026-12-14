import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { config as loadEnv } from 'dotenv';
import { PrismaClient } from '@prisma/client';

const rootEnvPath = resolve(__dirname, '../../../.env');
if (!process.env.DATABASE_URL && existsSync(rootEnvPath)) {
  loadEnv({ path: rootEnvPath });
}

declare global {
  var __jobSearchPrisma__: PrismaClient | undefined;
}

export const prisma: PrismaClient =
  globalThis.__jobSearchPrisma__ ?? new PrismaClient();

if (process.env.NODE_ENV !== 'production') {
  globalThis.__jobSearchPrisma__ = prisma;
}

export async function checkDatabaseConnection(): Promise<boolean> {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}

export * from '@prisma/client';
export * from './jobs-ingestion';
export * from './analysis-persistence';
export * from './applications-prepare';
export * from './notifications';
