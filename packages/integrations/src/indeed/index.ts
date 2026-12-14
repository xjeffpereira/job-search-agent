import type { SourceCapabilities } from '../contracts';

export const indeedCapabilities: SourceCapabilities = {
  provider: 'INDEED',
  displayName: 'Indeed',
  tier: 'TIER_2_ASSISTED',
  available: true,
  integrationMethod: 'ASSISTED_ONLY',
  requiresAuth: false,
  searchAvailable: false,
  apiApplyAvailable: false,
  applyMode: 'MANUAL',
  limitations: [
    'API do Indeed exige credenciais de programa/parceiro aprovado.',
    'Suporta ingestão por URL/alerta e abertura manual assistida.',
  ],
  lastSyncAt: null,
};
