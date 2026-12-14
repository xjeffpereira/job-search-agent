import type { ExecutionMode, JobSourceProvider, JobSourceTier } from '@job-search/shared';

export type IntegrationMethod =
  | 'OFFICIAL_API'
  | 'PUBLIC_FEED'
  | 'USER_INGESTION'
  | 'ASSISTED_ONLY'
  | 'MOCK';

export interface SourceCapabilities {
  provider: JobSourceProvider;
  displayName: string;
  tier: JobSourceTier;
  available: boolean;
  integrationMethod: IntegrationMethod;
  requiresAuth: boolean;
  searchAvailable: boolean;
  apiApplyAvailable: boolean;
  applyMode: ExecutionMode;
  limitations: string[];
  lastSyncAt: Date | null;
}

export interface NormalizedSearchCriteria {
  roles: string[];
  keywords: string[];
  excludedKeywords?: string[];
  location?: string;
  modality?: string;
}

export interface NormalizedJobPayload {
  externalId: string | null;
  url: string;
  title: string;
  company: string;
  description: string;
  modality: string | null;
  contractType: string | null;
  seniority: string | null;
  location: string | null;
  salaryMin: number | null;
  salaryMax: number | null;
  salaryDisclosed: boolean;
  publishedAt: Date | null;
  expiresAt: Date | null;
}

export interface JobSourceAdapter {
  getCapabilities(): SourceCapabilities;
  fetchJobs(
    criteria: NormalizedSearchCriteria,
  ): Promise<{ jobs: NormalizedJobPayload[]; errors: string[] }>;
}

export interface ApplicationDraftPayload {
  coverLetter: string;
  responses: Array<{ key: string; label: string; answerText: string; required: boolean }>;
  missingFields: string[];
}

export interface ApprovedApplicationSnapshot {
  applicationId: string;
  jobId: string;
  jobUrl: string;
  resumeId: string;
  resumeVersion: number;
  resumeFilePath: string;
  coverLetter: string;
  responses: Array<{ key: string; label: string; answerText: string }>;
  approvedContentHash: string;
  approvedAt: string;
}

export interface SubmissionResult {
  outcome: 'SUBMITTED' | 'NEEDS_ACTION' | 'FAILED';
  confirmationRef?: string;
  reason?: string;
  requiresHumanAction?: boolean;
}

export interface JobApplicationAdapter {
  provider: JobSourceProvider;
  mode: ExecutionMode;
  checkAvailability(jobUrl: string): Promise<boolean>;
  prepareApplication(job: NormalizedJobPayload, profile: unknown): Promise<ApplicationDraftPayload>;
  submitApplication(application: ApprovedApplicationSnapshot): Promise<SubmissionResult>;
}
