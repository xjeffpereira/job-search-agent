import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ApplicationSubmitQueueService } from './application-submit-queue.service';
import { ApplicationsController } from './applications.controller';
import {
  APPLICATION_WRITER_PROVIDER,
  ApplicationsService,
} from './applications.service';

@Module({
  imports: [AuthModule],
  controllers: [ApplicationsController],
  providers: [
    ApplicationsService,
    ApplicationSubmitQueueService,
    { provide: APPLICATION_WRITER_PROVIDER, useValue: null },
  ],
  exports: [ApplicationsService],
})
export class ApplicationsModule {}
