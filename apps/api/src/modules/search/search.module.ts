import { Module } from '@nestjs/common';
import { RateLimitGuard } from '../../common/guards/rate-limit.guard';
import { AuthModule } from '../auth/auth.module';
import { SearchQueueService } from './search-queue.service';
import { SearchController } from './search.controller';
import { SearchService } from './search.service';

@Module({
  imports: [AuthModule],
  controllers: [SearchController],
  providers: [SearchQueueService, SearchService, RateLimitGuard],
  exports: [SearchService],
})
export class SearchModule {}
