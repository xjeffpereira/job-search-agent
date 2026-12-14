import {
  Body,
  Controller,
  Get,
  Inject,
  Patch,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  updateAutomationConfigSchema,
  type UpdateAutomationConfigInput,
} from '@job-search/shared';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import {
  CurrentUser,
  type AuthenticatedUser,
} from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AutomationService } from './automation.service';

@Controller('automation')
@UseGuards(JwtAuthGuard)
export class AutomationController {
  constructor(
    @Inject(AutomationService)
    private readonly automationService: AutomationService,
  ) {}

  @Get('config')
  getConfig(@CurrentUser() user: AuthenticatedUser) {
    return this.automationService.getConfig(user.id);
  }

  @Patch('config')
  updateConfig(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateAutomationConfigSchema))
    body: UpdateAutomationConfigInput,
  ) {
    return this.automationService.updateConfig(user.id, body);
  }

  @Get('logs')
  listLogs(
    @CurrentUser() user: AuthenticatedUser,
    @Query('limit') limit?: string,
  ) {
    const parsed = limit ? Number.parseInt(limit, 10) : 50;
    return this.automationService.listLogs(
      user.id,
      Number.isFinite(parsed) ? parsed : 50,
    );
  }
}
