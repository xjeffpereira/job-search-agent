import type { ExecutionMode } from '@job-search/shared';

export type ExecutionOutcome = 'SUBMITTED' | 'NEEDS_ACTION' | 'FAILED';

export interface SubmissionResult {
  outcome: ExecutionOutcome;
  confirmationRef?: string;
  reason: string;
  eventType:
    | 'SUBMITTED_CONFIRMED'
    | 'HUMAN_INTERVENTION_REQUIRED'
    | 'INCONCLUSIVE_RESULT'
    | 'SUBMISSION_FAILED';
  metadata?: Record<string, unknown>;
}

export interface ApprovedApplicationContext {
  applicationId: string;
  jobId: string;
  jobUrl: string;
  jobTitle: string;
  company: string;
  executionMode: ExecutionMode;
  approvedContentHash: string;
  coverLetter: string;
  resumeFilePath?: string;
  responses: Array<{
    questionKey: string;
    questionLabel: string;
    answerText: string;
  }>;
  candidate: {
    name: string;
    email: string;
  };
  apiApplyAvailable?: boolean;
}

export interface ExecutionAdapter {
  readonly mode: ExecutionMode;
  checkAvailability(jobUrl: string): Promise<boolean>;
  submit(ctx: ApprovedApplicationContext): Promise<SubmissionResult>;
}
