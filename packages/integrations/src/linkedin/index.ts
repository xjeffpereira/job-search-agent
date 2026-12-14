import type { SourceCapabilities } from '../contracts';

export const linkedinCapabilities: SourceCapabilities = {
  provider: 'LINKEDIN',
  displayName: 'LinkedIn',
  tier: 'TIER_2_ASSISTED',
  available: true,
  integrationMethod: 'ASSISTED_ONLY',
  requiresAuth: true,
  searchAvailable: false,
  apiApplyAvailable: false,
  applyMode: 'BROWSER_ASSISTED',
  limitations: [
    'Sem API pública para busca e envio automatizado por candidatos individuais.',
    'Suporta ingestão via alertas de e-mail / URL manual e fluxo assistido com sessão do usuário.',
  ],
  lastSyncAt: null,
};
