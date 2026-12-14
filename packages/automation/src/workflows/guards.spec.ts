import { describe, expect, it } from 'vitest';
import { validatePreSubmissionGuards } from './index';

describe('pre-submission automation guards', () => {
  it('allows submission only when every business rule guard passes', () => {
    const result = validatePreSubmissionGuards({
      status: 'APPROVED',
      approvedContentHash: 'abc123',
      currentContentHash: 'abc123',
      jobAvailable: true,
      missingFields: [],
      hasActiveDuplicate: false,
      automationPaused: false,
    });

    expect(result.allowed).toBe(true);
    expect(result.reasons).toHaveLength(0);
  });

  it('blocks submission on unapproved, mismatched hash, expired job, or paused automation', () => {
    const result = validatePreSubmissionGuards({
      status: 'PENDING_REVIEW',
      approvedContentHash: 'abc123',
      currentContentHash: 'different',
      jobAvailable: false,
      missingFields: ['pretensao_salarial'],
      hasActiveDuplicate: true,
      automationPaused: true,
    });

    expect(result.allowed).toBe(false);
    expect(result.reasons).toHaveLength(6);
  });
});
