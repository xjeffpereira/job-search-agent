import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  CurrentUser,
  type AuthenticatedUser,
} from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AnalysisService } from './analysis.service';

@Controller('analysis')
@UseGuards(JwtAuthGuard)
export class AnalysisController {
  constructor(
    @Inject(AnalysisService) private readonly analysisService: AnalysisService,
  ) {}

  @Get()
  async listAnalyses(@CurrentUser() user: AuthenticatedUser) {
    return this.analysisService.listAnalyses(user.id);
  }

  @Get(':id')
  async getAnalysis(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.analysisService.getAnalysis(user.id, id);
  }

  @Post('jobs/:jobId')
  @HttpCode(HttpStatus.OK)
  async analyzeJob(
    @CurrentUser() user: AuthenticatedUser,
    @Param('jobId') jobId: string,
  ) {
    return this.analysisService.analyzeJobForUser(user.id, jobId);
  }
}
