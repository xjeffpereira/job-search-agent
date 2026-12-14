import { describe, expect, it } from 'vitest';
import { DEFAULT_SOURCE_CAPABILITIES } from './index';

describe('integrations capabilities registry', () => {
  it('registers all 6 initial adapters without scraping', () => {
    expect(DEFAULT_SOURCE_CAPABILITIES).toHaveLength(6);
    const providers = DEFAULT_SOURCE_CAPABILITIES.map((c) => c.provider);
    expect(providers).toEqual([
      'CAREER_SITE',
      'GUPY',
      'LINKEDIN',
      'INDEED',
      'INFOJOBS',
      'GLASSDOOR',
    ]);
  });

  it('separates search availability from apply mode', () => {
    const linkedin = DEFAULT_SOURCE_CAPABILITIES.find((c) => c.provider === 'LINKEDIN');
    expect(linkedin?.searchAvailable).toBe(false);
    expect(linkedin?.applyMode).toBe('BROWSER_ASSISTED');
  });
});
