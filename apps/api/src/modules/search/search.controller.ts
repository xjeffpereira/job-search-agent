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
  UseGuards,
} from '@nestjs/common';
import {
  createSearchConfigSchema,
  triggerManualSearchSchema,
  updateJobSourceSchema,
  updateSearchConfigSchema,
  type CreateSearchConfigInput,
  type TriggerManualSearchInput,
  type UpdateJobSourceInput,
  type UpdateSearchConfigInput,
} from '@job-search/shared';
import { RateLimit, RateLimitGuard } from '../../common/guards/rate-limit.guard';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import {
  CurrentUser,
  type AuthenticatedUser,
} from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { SearchService } from './search.service';

@Controller('search')
@UseGuards(JwtAuthGuard)
export class SearchController {
  constructor(
    @Inject(SearchService) private readonly searchService: SearchService,
  ) {}

  @Get('configs')
  async listConfigs(@CurrentUser() user: AuthenticatedUser) {
    return this.searchService.listConfigs(user.id);
  }

  @Get('configs/:id')
  async getConfig(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.searchService.getConfig(user.id, id);
  }

  @Post('configs')
  async createConfig(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createSearchConfigSchema))
    body: CreateSearchConfigInput,
  ) {
    return this.searchService.createConfig(user.id, body);
  }

  @Patch('configs/:id')
  async updateConfig(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateSearchConfigSchema))
    body: UpdateSearchConfigInput,
  ) {
    return this.searchService.updateConfig(user.id, id, body);
  }

  @Post('configs/:id/activate')
  @HttpCode(HttpStatus.OK)
  async activateConfig(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.searchService.activateConfig(user.id, id);
  }

  @Post('configs/:id/deactivate')
  @HttpCode(HttpStatus.OK)
  async deactivateConfig(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.searchService.deactivateConfig(user.id, id);
  }

  @Post('configs/:id/pause')
  @HttpCode(HttpStatus.OK)
  async pauseConfig(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.searchService.pauseConfig(user.id, id);
  }

  @Post('configs/:id/resume')
  @HttpCode(HttpStatus.OK)
  async resumeConfig(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.searchService.resumeConfig(user.id, id);
  }

  @Post('configs/:id/run')
  @HttpCode(HttpStatus.ACCEPTED)
  @UseGuards(RateLimitGuard)
  @RateLimit({ max: 10, windowSeconds: 60, keyPrefix: 'search-run' })
  async triggerManualSearch(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(triggerManualSearchSchema))
    body: TriggerManualSearchInput,
  ) {
    return this.searchService.triggerManualSearch(user.id, id, body);
  }

  @Delete('configs/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteConfig(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    await this.searchService.deleteConfig(user.id, id);
  }

  @Get('sources')
  async listSources(@CurrentUser() user: AuthenticatedUser) {
    return this.searchService.listSources(user.id);
  }

  @Patch('sources/:id')
  async updateSource(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateJobSourceSchema))
    body: UpdateJobSourceInput,
  ) {
    return this.searchService.updateSource(user.id, id, body);
  }

  @Post('sources/:id/toggle')
  @HttpCode(HttpStatus.OK)
  async toggleSource(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.searchService.toggleSource(user.id, id);
  }
}
