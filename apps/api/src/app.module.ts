import { Module } from '@nestjs/common';
import { RedisModule } from './common/redis.module';
import { AnalysisModule } from './modules/analysis/analysis.module';
import { ApplicationsModule } from './modules/applications/applications.module';
import { AuthModule } from './modules/auth/auth.module';
import { AutomationModule } from './modules/automation/automation.module';
import { HealthController } from './modules/health/health.controller';
import { HealthService } from './modules/health/health.service';
import { JobsModule } from './modules/jobs/jobs.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { ProfilesModule } from './modules/profiles/profiles.module';
import { ResumesModule } from './modules/resumes/resumes.module';
import { SearchModule } from './modules/search/search.module';
import { UsersModule } from './modules/users/users.module';

@Module({
  imports: [
    RedisModule,
    AuthModule,
    UsersModule,
    ProfilesModule,
    ResumesModule,
    SearchModule,
    JobsModule,
    AnalysisModule,
    ApplicationsModule,
    AutomationModule,
    NotificationsModule,
  ],
  controllers: [HealthController],
  providers: [HealthService],
})
export class AppModule {}
