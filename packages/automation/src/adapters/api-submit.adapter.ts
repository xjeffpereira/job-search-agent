import type {
  ApprovedApplicationContext,
  ExecutionAdapter,
  SubmissionResult,
} from '../types';
import { checkUrlAvailability } from '../playwright/captcha-detector';

export class ApiSubmitAdapter implements ExecutionAdapter {
  readonly mode = 'API' as const;

  async checkAvailability(jobUrl: string): Promise<boolean> {
    return checkUrlAvailability(jobUrl);
  }

  async submit(ctx: ApprovedApplicationContext): Promise<SubmissionResult> {
    if (!ctx.apiApplyAvailable) {
      return {
        outcome: 'NEEDS_ACTION',
        eventType: 'HUMAN_INTERVENTION_REQUIRED',
        reason:
          'Fonte não possui integração oficial de envio por API autorizada (RN011). Utilize BROWSER_ASSISTED ou MANUAL.',
        metadata: { jobUrl: ctx.jobUrl },
      };
    }

    return {
      outcome: 'NEEDS_ACTION',
      eventType: 'HUMAN_INTERVENTION_REQUIRED',
      reason:
        'Envio por API oficial requer credencial OAuth/parceiro configurada; encaminhado para conclusão assistida.',
      metadata: { jobUrl: ctx.jobUrl },
    };
  }
}
