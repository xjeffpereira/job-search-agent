export * from './contracts';
export * from './normalizer';
export * from './gupy';
export * from './linkedin';
export * from './indeed';
export * from './infojobs';
export * from './glassdoor';
export * from './career-sites';
export * from './email-alerts/parser';
export * from './mock/test-mock.adapter';

import type { SourceCapabilities } from './contracts';
import { careerSitesCapabilities } from './career-sites';
import { glassdoorCapabilities } from './glassdoor';
import { gupyCapabilities } from './gupy';
import { indeedCapabilities } from './indeed';
import { infojobsCapabilities } from './infojobs';
import { linkedinCapabilities } from './linkedin';

export const DEFAULT_SOURCE_CAPABILITIES: SourceCapabilities[] = [
  careerSitesCapabilities,
  gupyCapabilities,
  linkedinCapabilities,
  indeedCapabilities,
  infojobsCapabilities,
  glassdoorCapabilities,
];
