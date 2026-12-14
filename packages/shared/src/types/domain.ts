export const APPLICATION_STATUSES = [
  'DRAFT',
  'PENDING_REVIEW',
  'APPROVED',
  'PROCESSING',
  'SUBMITTED',
  'FAILED',
  'NEEDS_ACTION',
  'CANCELLED',
  'REJECTED',
] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const EXECUTION_MODES = ['API', 'BROWSER_ASSISTED', 'MANUAL'] as const;
export type ExecutionMode = (typeof EXECUTION_MODES)[number];

export const JOB_SOURCE_TIERS = [
  'TIER_1_AUTHORIZED',
  'TIER_2_ASSISTED',
  'TEST_MOCK',
] as const;
export type JobSourceTier = (typeof JOB_SOURCE_TIERS)[number];

export const JOB_SOURCE_PROVIDERS = [
  'GREENHOUSE',
  'LEVER',
  'ASHBY',
  'WORKABLE',
  'RSS',
  'MANUAL_URL',
  'EMAIL_ALERT',
  'GUPY',
  'LINKEDIN',
  'INDEED',
  'INFOJOBS',
  'GLASSDOOR',
  'CAREER_SITE',
] as const;
export type JobSourceProvider = (typeof JOB_SOURCE_PROVIDERS)[number];

export const COMPATIBILITY_CLASSIFICATIONS = [
  'HIGH',
  'INTERMEDIATE',
  'LOW',
] as const;
export type CompatibilityClassification =
  (typeof COMPATIBILITY_CLASSIFICATIONS)[number];

export const POST_SUBMISSION_OUTCOMES = [
  'NONE',
  'INTERVIEW',
  'OFFER',
  'REJECTED_BY_COMPANY',
  'WITHDRAWN',
] as const;
export type PostSubmissionOutcome = (typeof POST_SUBMISSION_OUTCOMES)[number];
