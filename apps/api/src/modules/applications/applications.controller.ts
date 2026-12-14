import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  approveApplicationSchema,
  completeAssistedSchema,
  createApplicationSchema,
  listApplicationsQuerySchema,
  rejectApplicationSchema,
  updateApplicationSchema,
  updateOutcomeSchema,
  type ApproveApplicationInput,
  type CompleteAssistedInput,
  type CreateApplicationInput,
  type ListApplicationsQuery,
  type RejectApplicationInput,
  type UpdateApplicationInput,
  type UpdateOutcomeInput,
} from '@job-search/shared';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import {
  CurrentUser,
  type AuthenticatedUser,
} from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ApplicationsService } from './applications.service';

@Controller('applications')
@UseGuards(JwtAuthGuard)
export class ApplicationsController {
  constructor(
    @Inject(ApplicationsService)
    private readonly applicationsService: ApplicationsService,
  ) {}

  @Get()
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query(new ZodValidationPipe(listApplicationsQuerySchema))
    query: ListApplicationsQuery,
  ) {
    return this.applicationsService.listApplications(user.id, query);
  }

  @Get(':id')
  findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.applicationsService.getApplication(user.id, id);
  }

  @Post()
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createApplicationSchema))
    body: CreateApplicationInput,
  ) {
    return this.applicationsService.createApplication(user.id, body);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateApplicationSchema))
    body: UpdateApplicationInput,
  ) {
    return this.applicationsService.updateApplication(user.id, id, body);
  }

  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  approve(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(approveApplicationSchema))
    body: ApproveApplicationInput,
  ) {
    return this.applicationsService.approveApplication(user.id, id, body);
  }

  @Post(':id/reject')
  @HttpCode(HttpStatus.OK)
  reject(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(rejectApplicationSchema))
    body: RejectApplicationInput,
  ) {
    return this.applicationsService.rejectApplication(user.id, id, body);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  cancel(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.applicationsService.cancelApplication(user.id, id);
  }

  @Patch(':id/outcome')
  updateOutcome(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateOutcomeSchema))
    body: UpdateOutcomeInput,
  ) {
    return this.applicationsService.updateOutcome(user.id, id, body);
  }

  @Post(':id/submit')
  @HttpCode(HttpStatus.ACCEPTED)
  submit(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.applicationsService.submitApplication(user.id, id);
  }

  @Post(':id/complete-assisted')
  @HttpCode(HttpStatus.OK)
  completeAssisted(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(completeAssistedSchema))
    body: CompleteAssistedInput,
  ) {
    return this.applicationsService.completeAssisted(user.id, id, body);
  }
}
