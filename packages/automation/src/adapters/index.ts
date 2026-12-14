import type { ExecutionMode } from '@job-search/shared';
import type { ApprovedApplicationSnapshot, SubmissionResult } from '@job-search/integrations';

export interface AutomationExecutionAdapter {
  mode: ExecutionMode;
  execute(snapshot: ApprovedApplicationSnapshot): Promise<SubmissionResult>;
}
