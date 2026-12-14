import { describe, expect, it } from 'vitest';
import { computeContentHash, computeDedupFingerprint } from './hash';

describe('hash utilities', () => {
  it('produces identical SHA-256 hashes regardless of object key order', () => {
    const a = { b: 2, a: 1, nested: { z: true, y: 'ok' } };
    const b = { nested: { y: 'ok', z: true }, a: 1, b: 2 };

    expect(computeContentHash(a)).toBe(computeContentHash(b));
    expect(computeContentHash(a)).toHaveLength(64);
  });

  it('produces identical dedup fingerprints across casing and accents', () => {
    const fp1 = computeDedupFingerprint('Empresa S.A.', 'Product Owner Pleno', 'Remoto');
    const fp2 = computeDedupFingerprint('empresa sa', 'Product Owner Pleno', 'remoto');

    expect(fp1).toBe(fp2);
  });
});
