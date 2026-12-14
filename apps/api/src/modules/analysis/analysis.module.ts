import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AnalysisController } from './analysis.controller';
import { AnalysisService, JOB_ANALYZER_PROVIDER } from './analysis.service';

@Module({
  imports: [AuthModule],
  controllers: [AnalysisController],
  providers: [
    {
      provide: JOB_ANALYZER_PROVIDER,
      useValue: null,
    },
    AnalysisService,
  ],
  exports: [AnalysisService],
})
export class AnalysisModule {}
