import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { config as loadEnv } from 'dotenv';
import { PrismaClient } from '@prisma/client';
import { hashPassword } from '@job-search/shared/server';

const rootEnvPath = resolve(__dirname, '../../../.env');
if (!process.env.DATABASE_URL && existsSync(rootEnvPath)) {
  loadEnv({ path: rootEnvPath });
}

async function main(): Promise<void> {
  const [, , emailArg, newPasswordArg] = process.argv;

  if (!emailArg || !newPasswordArg || newPasswordArg.length < 8) {
    console.error(
      'Usage: pnpm auth:reset-password <email> <new-password (min 8 chars)>',
    );
    process.exitCode = 1;
    return;
  }

  const prisma = new PrismaClient();
  try {
    const email = emailArg.trim().toLowerCase();
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user || user.deletedAt) {
      console.error(`User not found: ${email}`);
      process.exitCode = 1;
      return;
    }

    const passwordHash = await hashPassword(newPasswordArg);
    await prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash,
        tokenVersion: { increment: 1 },
        passwordResetTokenHash: null,
        passwordResetExpiresAt: null,
      },
    });

    console.log(
      JSON.stringify({
        event: 'auth:reset-password',
        status: 'ok',
        email,
      }),
    );
  } finally {
    await prisma.$disconnect();
  }
}

void main();
