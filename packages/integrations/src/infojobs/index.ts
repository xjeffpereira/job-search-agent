import type { SourceCapabilities } from '../contracts';

export const infojobsCapabilities: SourceCapabilities = {
  provider: 'INFOJOBS',
  displayName: 'InfoJobs',
  tier: 'TIER_2_ASSISTED',
  available: true,
  integrationMethod: 'ASSISTED_ONLY',
  requiresAuth: true,
  searchAvailable: false,
  apiApplyAvailable: false,
  applyMode: 'MANUAL',
  limitations: [
    'Sem integração pública aberta para candidatos individuais.',
    'Suporta ingestão manual e acompanhamento no dashboard.',
  ],
  lastSyncAt: null,
};
