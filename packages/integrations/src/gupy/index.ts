import type { SourceCapabilities } from '../contracts';

export const gupyCapabilities: SourceCapabilities = {
  provider: 'GUPY',
  displayName: 'Gupy',
  tier: 'TIER_2_ASSISTED',
  available: true,
  integrationMethod: 'ASSISTED_ONLY',
  requiresAuth: true,
  searchAvailable: false,
  apiApplyAvailable: false,
  applyMode: 'BROWSER_ASSISTED',
  limitations: [
    'API oficial da Gupy é voltada a clientes/parceiros B2B, sem API pública para busca individual.',
    'Suporta ingestão por URL manual/alerta e candidatura assistida sem scraping.',
  ],
  lastSyncAt: null,
};
