import { describe, expect, it, vi } from 'vitest';
import {
  CareerSitesAdapter,
  TestMockJobSourceAdapter,
  inferContractType,
  inferModality,
  inferSeniority,
  stripHtml,
} from './index';

describe('Job normalizer and Tier 1 adapters', () => {
  it('strips HTML and infers modality, contract type, and seniority', () => {
    expect(stripHtml('<p>Vaga <b>Remota</b>&nbsp;CLT</p>')).toBe('Vaga Remota CLT');
    expect(inferModality('Trabalho 100% Remoto')).toBe('REMOTE');
    expect(inferContractType('Contratação PJ ou CLT')).toBe('CLT');
    expect(inferSeniority('Product Owner Pleno')).toBe('PLENO');
  });

  it('fetches and normalizes Greenhouse, Lever, and RSS jobs while isolating per-board failures', async () => {
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('boards-api.greenhouse.io/v1/boards/good')) {
        return {
          ok: true,
          json: async () => ({
            jobs: [
              {
                id: 101,
                title: 'Product Owner Pleno',
                absolute_url: 'https://boards.greenhouse.io/good/jobs/101',
                location: { name: 'Remote - Brasil' },
                content: '<p>Scrum e backlog CLT</p>',
                updated_at: '2026-12-10T10:00:00Z',
              },
            ],
          }),
        } as Response;
      }
      if (url.includes('boards-api.greenhouse.io/v1/boards/broken')) {
        return { ok: false, status: 503 } as Response;
      }
      if (url.includes('api.lever.co/v0/postings/acme')) {
        return {
          ok: true,
          json: async () => [
            {
              id: 'lev-1',
              text: 'Business Analyst Júnior',
              hostedUrl: 'https://jobs.lever.co/acme/lev-1',
              descriptionPlain: 'Levantamento de requisitos remoto PJ',
              categories: { location: 'Brasil', commitment: 'PJ' },
              createdAt: 1797000000000,
            },
          ],
        } as Response;
      }
      if (url.includes('example.com/feed.rss')) {
        return {
          ok: true,
          text: async () => `
            <rss><channel>
              <item>
                <title>Analista de Requisitos</title>
                <link>https://example.com/vagas/1</link>
                <guid>rss-1</guid>
                <description><![CDATA[Vaga remota para Analista de Requisitos]]></description>
              </item>
            </channel></rss>
          `,
        } as Response;
      }
      return { ok: false, status: 404 } as Response;
    }) as unknown as typeof fetch;

    const adapter = new CareerSitesAdapter(
      {
        greenhouseBoards: ['good', 'broken'],
        leverSites: ['acme'],
        rssFeeds: ['https://example.com/feed.rss'],
      },
      mockFetch,
    );

    const { jobs, errors } = await adapter.fetchJobs({
      roles: ['Product Owner', 'Business Analyst', 'Analista de Requisitos'],
      keywords: [],
    });

    expect(jobs).toHaveLength(3);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain('503');
    expect(jobs[0].modality).toBe('REMOTE');
    expect(jobs[0].salaryDisclosed).toBe(false);
  });

  it('blocks TEST_MOCK adapter in production mode', async () => {
    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    const mockAdapter = new TestMockJobSourceAdapter();
    await expect(
      mockAdapter.fetchJobs({ roles: [], keywords: [] }),
    ).rejects.toThrow('TEST_MOCK');
    process.env.NODE_ENV = prevEnv;
  });
});
