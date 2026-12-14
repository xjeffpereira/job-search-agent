import type {
  ApprovedApplicationContext,
  ExecutionAdapter,
  SubmissionResult,
} from '../types';
import { checkUrlAvailability } from '../playwright/captcha-detector';

export class ManualSubmitAdapter implements ExecutionAdapter {
  readonly mode = 'MANUAL' as const;

  async checkAvailability(jobUrl: string): Promise<boolean> {
    return checkUrlAvailability(jobUrl);
  }

  async submit(ctx: ApprovedApplicationContext): Promise<SubmissionResult> {
    return {
      outcome: 'NEEDS_ACTION',
      eventType: 'HUMAN_INTERVENTION_REQUIRED',
      reason: `Modo MANUAL: abra ${ctx.jobUrl}, envie a candidatura e confirme o protocolo no dashboard.`,
      metadata: { jobUrl: ctx.jobUrl },
    };
  }
}
