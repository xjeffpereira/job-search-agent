import { timingSafeEqual } from 'node:crypto';
import {
  Body,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  emailAlertWebhookSchema,
  type EmailAlertWebhookInput,
} from '@job-search/shared';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { JobsService } from './jobs.service';

@Controller('webhooks')
export class JobsWebhookController {
  constructor(
    @Inject(JobsService) private readonly jobsService: JobsService,
  ) {}

  @Post('email-alerts')
  @HttpCode(HttpStatus.OK)
  async receiveEmailAlert(
    @Headers('x-ingest-secret') secretHeader: string | undefined,
    @Body(new ZodValidationPipe(emailAlertWebhookSchema))
    body: EmailAlertWebhookInput,
  ) {
    const expected = process.env.EMAIL_INGEST_WEBHOOK_SECRET;
    if (!expected) {
      throw new ServiceUnavailableException(
        'EMAIL_INGEST_WEBHOOK_SECRET não configurado',
      );
    }

    const provided = secretHeader ?? '';
    const expectedBuf = Buffer.from(expected, 'utf8');
    const providedBuf = Buffer.from(provided, 'utf8');
    if (
      expectedBuf.length !== providedBuf.length ||
      !timingSafeEqual(expectedBuf, providedBuf)
    ) {
      throw new UnauthorizedException('Segredo de webhook inválido');
    }

    return this.jobsService.ingestEmailAlertByEmail(body);
  }
}
