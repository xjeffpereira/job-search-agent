import type {
  JobSourceAdapter,
  NormalizedJobPayload,
  NormalizedSearchCriteria,
  SourceCapabilities,
} from '../contracts';
import { matchesSearchCriteria } from '../normalizer';
import { fetchGreenhouseBoardJobs } from './greenhouse.adapter';
import { fetchLeverSiteJobs } from './lever.adapter';
import { fetchRssFeedJobs } from './rss.adapter';

export const careerSitesCapabilities: SourceCapabilities = {
  provider: 'CAREER_SITE',
  displayName: 'Sites de Empresas e ATS Públicos',
  tier: 'TIER_1_AUTHORIZED',
  available: true,
  integrationMethod: 'OFFICIAL_API',
  requiresAuth: false,
  searchAvailable: true,
  apiApplyAvailable: false,
  applyMode: 'BROWSER_ASSISTED',
  limitations: [
    'Cobertura depende de boards públicos (Greenhouse, Lever, Ashby, Workable) ou feeds RSS/JSON-LD autorizados.',
  ],
  lastSyncAt: null,
};

export interface CareerSitesConfig {
  greenhouseBoards?: string[];
  leverSites?: string[];
  rssFeeds?: string[];
}

export class CareerSitesAdapter implements JobSourceAdapter {
  constructor(
    private readonly config: CareerSitesConfig = {},
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  getCapabilities(): SourceCapabilities {
    return careerSitesCapabilities;
  }

  async fetchJobs(
    criteria: NormalizedSearchCriteria,
  ): Promise<{ jobs: NormalizedJobPayload[]; errors: string[] }> {
    const errors: string[] = [];
    const collected: NormalizedJobPayload[] = [];

    for (const board of this.config.greenhouseBoards ?? []) {
      try {
        const jobs = await fetchGreenhouseBoardJobs(board, this.fetchImpl);
        collected.push(...jobs);
      } catch (err) {
        errors.push(err instanceof Error ? err.message : `Greenhouse ${board} error`);
      }
    }

    for (const site of this.config.leverSites ?? []) {
      try {
        const jobs = await fetchLeverSiteJobs(site, this.fetchImpl);
        collected.push(...jobs);
      } catch (err) {
        errors.push(err instanceof Error ? err.message : `Lever ${site} error`);
      }
    }

    for (const feed of this.config.rssFeeds ?? []) {
      try {
        const jobs = await fetchRssFeedJobs(feed, this.fetchImpl);
        collected.push(...jobs);
      } catch (err) {
        errors.push(err instanceof Error ? err.message : `RSS ${feed} error`);
      }
    }

    return {
      jobs: collected.filter((job) => matchesSearchCriteria(job, criteria)),
      errors,
    };
  }
}
