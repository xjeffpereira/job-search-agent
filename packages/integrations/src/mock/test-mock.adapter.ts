import type {
  JobSourceAdapter,
  NormalizedJobPayload,
  NormalizedSearchCriteria,
  SourceCapabilities,
} from '../contracts';

export const testMockCapabilities: SourceCapabilities = {
  provider: 'CAREER_SITE',
  displayName: 'TEST_MOCK Adapter',
  tier: 'TEST_MOCK',
  available: process.env.NODE_ENV !== 'production',
  integrationMethod: 'MOCK',
  requiresAuth: false,
  searchAvailable: true,
  apiApplyAvailable: false,
  applyMode: 'MANUAL',
  limitations: ['Adaptador exclusivo para testes automatizados. Bloqueado em produção.'],
  lastSyncAt: null,
};

export class TestMockJobSourceAdapter implements JobSourceAdapter {
  constructor(private readonly fixtureJobs: NormalizedJobPayload[] = []) {}

  getCapabilities(): SourceCapabilities {
    return testMockCapabilities;
  }

  async fetchJobs(
    _criteria: NormalizedSearchCriteria,
  ): Promise<{ jobs: NormalizedJobPayload[]; errors: string[] }> {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('TEST_MOCK adapter cannot run in production');
    }
    return { jobs: this.fixtureJobs, errors: [] };
  }
}
