import { describe, expect, it } from 'vitest';
import {
  generateOpaqueToken,
  hashOpaqueToken,
  hashPassword,
  verifyPassword,
} from './password';

describe('password and opaque token utilities', () => {
  it('hashes passwords with unique salts and verifies matching passwords', async () => {
    const hash1 = await hashPassword('StrongPass123!');
    const hash2 = await hashPassword('StrongPass123!');

    expect(hash1).not.toBe(hash2);
    expect(hash1.startsWith('scrypt$16384$8$1$')).toBe(true);
    await expect(verifyPassword('StrongPass123!', hash1)).resolves.toBe(true);
    await expect(verifyPassword('WrongPass123!', hash1)).resolves.toBe(false);
    await expect(verifyPassword('StrongPass123!', 'malformed')).resolves.toBe(false);
  });

  it('generates opaque tokens whose SHA-256 digest matches hashOpaqueToken', () => {
    const { rawToken, tokenHash } = generateOpaqueToken();
    expect(rawToken.length).toBeGreaterThanOrEqual(32);
    expect(tokenHash).toHaveLength(64);
    expect(hashOpaqueToken(rawToken)).toBe(tokenHash);
  });
});
