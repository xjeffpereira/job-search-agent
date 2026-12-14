import type { SourceCapabilities } from '../contracts';

export const glassdoorCapabilities: SourceCapabilities = {
  provider: 'GLASSDOOR',
  displayName: 'Glassdoor',
  tier: 'TIER_2_ASSISTED',
  available: true,
  integrationMethod: 'ASSISTED_ONLY',
  requiresAuth: true,
  searchAvailable: false,
  apiApplyAvailable: false,
  applyMode: 'MANUAL',
  limitations: [
    'Sem API pública aberta para busca/envio individual.',
    'Suporta ingestão manual por URL e abertura assistida.',
  ],
  lastSyncAt: null,
};
