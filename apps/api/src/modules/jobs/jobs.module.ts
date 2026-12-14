import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { JobAnalysisQueueService } from './job-analysis-queue.service';
import { JobsWebhookController } from './jobs-webhook.controller';
import { JobsController } from './jobs.controller';
import { JobsService } from './jobs.service';

@Module({
  imports: [AuthModule],
  controllers: [JobsWebhookController, JobsController],
  providers: [JobsService, JobAnalysisQueueService],
  exports: [JobsService],
})
export class JobsModule {}
