import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { PrivateStorageService } from './private-storage.service';

describe('PrivateStorageService', () => {
  const tempRoot = mkdtempSync(join(tmpdir(), 'job-search-storage-'));
  const storage = new PrivateStorageService(tempRoot);

  afterAll(() => {
    rmSync(tempRoot, { recursive: true, force: true });
  });

  it('saves, reads, and prevents path traversal', async () => {
    const content = Buffer.from('%PDF-1.4\nhello', 'latin1');
    const key = await storage.saveFile('user-123', 'pdf', content);

    const loaded = await storage.readFile(key);
    expect(loaded.equals(content)).toBe(true);

    await expect(storage.readFile('../etc/passwd')).rejects.toThrow('traversal');

    await storage.deleteFile(key);
  });

  it('creates and verifies signed download tokens and rejects tampered or expired tokens', () => {
    const validToken = storage.createDownloadToken('res-1', 'user-1', 60);
    const decoded = storage.verifyDownloadToken(validToken);
    expect(decoded?.resumeId).toBe('res-1');
    expect(decoded?.userId).toBe('user-1');

    const tampered = `${validToken.slice(0, -1)}X`;
    expect(storage.verifyDownloadToken(tampered)).toBeNull();

    const expiredToken = storage.createDownloadToken('res-1', 'user-1', -10);
    expect(storage.verifyDownloadToken(expiredToken)).toBeNull();
  });
});
