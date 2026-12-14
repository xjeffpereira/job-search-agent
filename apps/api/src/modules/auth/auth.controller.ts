import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Patch,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import {
  changePasswordSchema,
  loginSchema,
  registerSchema,
  requestRecoverySchema,
  resetRecoverySchema,
  type ChangePasswordInput,
  type LoginInput,
  type RegisterInput,
  type RequestRecoveryInput,
  type ResetRecoveryInput,
} from '@job-search/shared';
import { RateLimit, RateLimitGuard } from '../../common/guards/rate-limit.guard';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { AuthService, SESSION_COOKIE_NAME } from './auth.service';
import {
  CurrentUser,
  type AuthenticatedUser,
} from './decorators/current-user.decorator';
import { JwtAuthGuard } from './guards/jwt-auth.guard';

@Controller('auth')
export class AuthController {
  constructor(@Inject(AuthService) private readonly authService: AuthService) {}

  private setSessionCookie(res: Response, token: string): void {
    res.cookie(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 1000 * 60 * 60 * 24 * 7,
    });
  }

  @Post('register')
  @UseGuards(RateLimitGuard)
  @RateLimit({ max: 10, windowSeconds: 300, keyPrefix: 'auth-register' })
  async register(
    @Body(new ZodValidationPipe(registerSchema)) body: RegisterInput,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.register(body);
    this.setSessionCookie(res, result.accessToken);
    return { user: result.user };
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @UseGuards(RateLimitGuard)
  @RateLimit({ max: 10, windowSeconds: 300, keyPrefix: 'auth-login' })
  async login(
    @Body(new ZodValidationPipe(loginSchema)) body: LoginInput,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.login(body);
    this.setSessionCookie(res, result.accessToken);
    return { user: result.user };
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  async logout(
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.authService.logout(user.id);
    res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
    return { status: 'logged_out' };
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  async me(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.getMe(user.id);
  }

  @Patch('password')
  @UseGuards(JwtAuthGuard)
  async changePassword(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(changePasswordSchema)) body: ChangePasswordInput,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.authService.changePassword(user.id, body);
    res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
    return { status: 'password_updated' };
  }

  @Post('recovery/request')
  @HttpCode(HttpStatus.OK)
  @UseGuards(RateLimitGuard)
  @RateLimit({ max: 5, windowSeconds: 300, keyPrefix: 'auth-recovery-req' })
  async requestRecovery(
    @Body(new ZodValidationPipe(requestRecoverySchema)) body: RequestRecoveryInput,
  ) {
    const response = await this.authService.requestPasswordRecovery(body);
    return { message: response.message };
  }

  @Post('recovery/reset')
  @HttpCode(HttpStatus.OK)
  @UseGuards(RateLimitGuard)
  @RateLimit({ max: 5, windowSeconds: 300, keyPrefix: 'auth-recovery-reset' })
  async resetRecovery(
    @Body(new ZodValidationPipe(resetRecoverySchema)) body: ResetRecoveryInput,
  ) {
    await this.authService.resetPassword(body);
    return { status: 'password_reset' };
  }
}
