import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { Injectable } from '@nestjs/common';

export interface DownloadTokenPayload {
  resumeId: string;
  userId: string;
  exp: number;
}

@Injectable()
export class PrivateStorageService {
  private readonly rootDir: string;

  constructor(rootDir?: string) {
    const monorepoRoot = this.findMonorepoRoot();
    const configured = rootDir ?? process.env.STORAGE_PATH ?? './storage/private';
    this.rootDir = configured.startsWith('/')
      ? resolve(configured)
      : resolve(monorepoRoot, configured);
  }

  private findMonorepoRoot(): string {
    let current = __dirname;
    for (let i = 0; i < 8; i += 1) {
      if (existsSync(resolve(current, 'pnpm-workspace.yaml'))) {
        return current;
      }
      const parent = dirname(current);
      if (parent === current) {
        break;
      }
      current = parent;
    }
    return resolve(__dirname, '../../../../..');
  }

  private getSigningSecret(): string {
    const secret =
      process.env.AUTH_SECRET ||
      process.env.JWT_SECRET ||
      'dev-private-storage-secret';
    if (
      process.env.NODE_ENV === 'production' &&
      (secret === 'replace_with_secure_secret' ||
        secret === 'dev-private-storage-secret')
    ) {
      throw new Error('AUTH_SECRET or JWT_SECRET must be configured in production');
    }
    return secret;
  }

  private resolveSafePath(storageKey: string): string {
    const fullPath = resolve(this.rootDir, storageKey);
    const normalizedRoot = this.rootDir.endsWith(sep)
      ? this.rootDir
      : `${this.rootDir}${sep}`;

    if (!fullPath.startsWith(normalizedRoot)) {
      throw new Error('Invalid storage key path traversal attempt');
    }
    return fullPath;
  }

  async saveFile(
    userId: string,
    extension: 'pdf' | 'docx',
    buffer: Buffer,
  ): Promise<string> {
    const safeUserSegment = userId.replace(/[^a-zA-Z0-9_-]/g, '');
    if (!safeUserSegment) {
      throw new Error('Invalid user identifier for storage');
    }

    const storageKey = `${safeUserSegment}/${randomUUID()}.${extension}`;
    const targetPath = this.resolveSafePath(storageKey);

    await mkdir(dirname(targetPath), { recursive: true });
    await writeFile(targetPath, buffer);
    return storageKey;
  }

  async readFile(storageKey: string): Promise<Buffer> {
    const targetPath = this.resolveSafePath(storageKey);
    return readFile(targetPath);
  }

  async deleteFile(storageKey: string): Promise<void> {
    const targetPath = this.resolveSafePath(storageKey);
    await rm(targetPath, { force: true });
  }

  createDownloadToken(
    resumeId: string,
    userId: string,
    ttlSeconds = 300,
  ): string {
    const payload: DownloadTokenPayload = {
      resumeId,
      userId,
      exp: Math.floor(Date.now() / 1000) + ttlSeconds,
    };
    const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString(
      'base64url',
    );
    const sig = createHmac('sha256', this.getSigningSecret())
      .update(encoded)
      .digest('base64url');
    return `${encoded}.${sig}`;
  }

  verifyDownloadToken(token: string): DownloadTokenPayload | null {
    const parts = token.split('.');
    if (parts.length !== 2) {
      return null;
    }
    const [encoded, providedSig] = parts;
    if (!encoded || !providedSig) {
      return null;
    }

    const expectedSig = createHmac('sha256', this.getSigningSecret())
      .update(encoded)
      .digest('base64url');

    const providedBuf = Buffer.from(providedSig, 'utf8');
    const expectedBuf = Buffer.from(expectedSig, 'utf8');
    if (
      providedBuf.length !== expectedBuf.length ||
      !timingSafeEqual(providedBuf, expectedBuf)
    ) {
      return null;
    }

    try {
      const parsed = JSON.parse(
        Buffer.from(encoded, 'base64url').toString('utf8'),
      ) as DownloadTokenPayload;

      if (
        !parsed.resumeId ||
        !parsed.userId ||
        typeof parsed.exp !== 'number' ||
        parsed.exp < Math.floor(Date.now() / 1000)
      ) {
        return null;
      }

      return parsed;
    } catch {
      return null;
    }
  }
}
