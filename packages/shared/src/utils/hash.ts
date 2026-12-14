import { createHash } from 'node:crypto';

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => a.localeCompare(b));
    return Object.fromEntries(entries.map(([k, v]) => [k, canonicalize(v)]));
  }
  return value;
}

/**
 * Generates a deterministic SHA-256 hash for an approval snapshot payload.
 */
export function computeContentHash(payload: unknown): string {
  const serialized = JSON.stringify(canonicalize(payload));
  return createHash('sha256').update(serialized, 'utf8').digest('hex');
}

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\./g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Generates a normalized cross-source fingerprint for job deduplication.
 */
export function computeDedupFingerprint(
  company: string,
  title: string,
  modality?: string | null,
): string {
  const canonical = [
    normalizeText(company),
    normalizeText(title),
    normalizeText(modality ?? 'unknown'),
  ].join('|');
  return createHash('sha256').update(canonical, 'utf8').digest('hex');
}
