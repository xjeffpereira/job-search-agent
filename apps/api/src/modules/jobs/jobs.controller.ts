import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  emailAlertIngestSchema,
  listJobsQuerySchema,
  manualJobIngestSchema,
  updateJobStatusSchema,
  type EmailAlertIngestInput,
  type ListJobsQuery,
  type ManualJobIngestInput,
  type UpdateJobStatusInput,
} from '@job-search/shared';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import {
  CurrentUser,
  type AuthenticatedUser,
} from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { JobsService } from './jobs.service';

@Controller('jobs')
@UseGuards(JwtAuthGuard)
export class JobsController {
  constructor(@Inject(JobsService) private readonly jobsService: JobsService) {}

  @Get()
  async listJobs(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(listJobsQuerySchema)) query: ListJobsQuery,
  ) {
    return this.jobsService.listJobs(user.id, query);
  }

  @Get(':id')
  async getJob(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.jobsService.getJob(user.id, id);
  }

  @Post('ingest')
  async ingestManualUrl(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(manualJobIngestSchema))
    body: ManualJobIngestInput,
  ) {
    return this.jobsService.ingestManualUrl(user.id, body);
  }

  @Post('ingest-email')
  @HttpCode(HttpStatus.OK)
  async ingestEmailAlert(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(emailAlertIngestSchema))
    body: EmailAlertIngestInput,
  ) {
    return this.jobsService.ingestEmailAlert(user.id, body);
  }

  @Patch(':id/status')
  async updateJobStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateJobStatusSchema))
    body: UpdateJobStatusInput,
  ) {
    return this.jobsService.updateJobStatus(user.id, id, body.status);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async softDeleteJob(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    await this.jobsService.softDeleteJob(user.id, id);
  }
}
