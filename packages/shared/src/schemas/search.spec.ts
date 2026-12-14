import { describe, expect, it } from 'vitest';
import {
  careerSiteSourceConfigSchema,
  createSearchConfigSchema,
  updateSearchConfigSchema,
} from './search';

describe('search schemas', () => {
  it('validates a complete search config with defaults', () => {
    const parsed = createSearchConfigSchema.parse({
      name: 'Product Owner Remoto',
      roles: ['Product Owner', 'Business Analyst'],
      salaryMin: 6353,
      salaryMax: 8453,
    });

    expect(parsed.minCompatibilityScore).toBe(75);
    expect(parsed.intervalMinutes).toBe(120);
    expect(parsed.isActive).toBe(true);
  });

  it('rejects inverted salary range, out-of-range frequency, and invalid score', () => {
    expect(() =>
      createSearchConfigSchema.parse({
        name: 'Inválida',
        roles: ['PO'],
        salaryMin: 9000,
        salaryMax: 5000,
      }),
    ).toThrow();

    expect(() =>
      updateSearchConfigSchema.parse({ intervalMinutes: 5 }),
    ).toThrow();

    expect(() =>
      updateSearchConfigSchema.parse({ minCompatibilityScore: 105 }),
    ).toThrow();
  });

  it('validates CareerSite RSS feeds and blocks unsafe protocols', () => {
    const valid = careerSiteSourceConfigSchema.parse({
      greenhouseBoards: ['acme'],
      rssFeeds: ['https://example.com/jobs.rss'],
    });
    expect(valid.greenhouseBoards).toEqual(['acme']);

    expect(() =>
      careerSiteSourceConfigSchema.parse({
        rssFeeds: ['javascript:alert(1)'],
      }),
    ).toThrow();
  });
});
