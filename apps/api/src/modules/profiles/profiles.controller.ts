import { Body, Controller, Get, Inject, Patch, UseGuards } from '@nestjs/common';
import {
  updateProfessionalProfileSchema,
  type UpdateProfessionalProfileInput,
} from '@job-search/shared';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import {
  CurrentUser,
  type AuthenticatedUser,
} from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ProfilesService } from './profiles.service';

@Controller('profiles')
@UseGuards(JwtAuthGuard)
export class ProfilesController {
  constructor(
    @Inject(ProfilesService) private readonly profilesService: ProfilesService,
  ) {}

  @Get('me')
  async getMyProfile(@CurrentUser() user: AuthenticatedUser) {
    return this.profilesService.getMyProfile(user.id);
  }

  @Patch('me')
  async updateMyProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateProfessionalProfileSchema))
    body: UpdateProfessionalProfileInput,
  ) {
    return this.profilesService.updateMyProfile(user.id, body);
  }
}
