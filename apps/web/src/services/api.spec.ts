import { describe, expect, it, vi } from 'vitest';
import { fetchHealthStatus } from './api';

describe('fetchHealthStatus', () => {
  it('parses a valid health response from API', async () => {
    const payload = {
      status: 'ok',
      timestamp: '2026-12-14T12:00:00.000Z',
      services: {
        api: 'up',
        database: 'up',
        redis: 'up',
        worker: 'up',
      },
    };

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => payload,
    }) as unknown as typeof fetch;

    const result = await fetchHealthStatus(mockFetch);
    expect(result).toEqual(payload);
  });

  it('throws on non-ok HTTP status', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 503,
    }) as unknown as typeof fetch;

    await expect(fetchHealthStatus(mockFetch)).rejects.toThrow('503');
  });
});
