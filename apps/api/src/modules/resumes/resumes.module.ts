import { Module } from '@nestjs/common';
import { PrivateStorageService } from '../../common/storage/private-storage.service';
import { AuthModule } from '../auth/auth.module';
import { ResumesController } from './resumes.controller';
import { RESUME_PARSER_PROVIDER, ResumesService } from './resumes.service';

@Module({
  imports: [AuthModule],
  controllers: [ResumesController],
  providers: [
    PrivateStorageService,
    {
      provide: RESUME_PARSER_PROVIDER,
      useValue: null,
    },
    ResumesService,
  ],
  exports: [ResumesService],
})
export class ResumesModule {}
