import {
  BadRequestException,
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
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
import {
  confirmResumeSchema,
  updateExtractedResumeSchema,
  type ConfirmResumeInput,
  type UpdateExtractedResumeInput,
} from '@job-search/shared';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { AuthService, SESSION_COOKIE_NAME } from '../auth/auth.service';
import {
  CurrentUser,
  type AuthenticatedUser,
} from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ResumesService } from './resumes.service';
import { MAX_RESUME_FILE_SIZE_BYTES } from './utils/file-validator';

@Controller('resumes')
export class ResumesController {
  constructor(
    @Inject(ResumesService) private readonly resumesService: ResumesService,
    @Inject(AuthService) private readonly authService: AuthService,
  ) {}

  @Post('upload')
  @UseGuards(JwtAuthGuard)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_RESUME_FILE_SIZE_BYTES },
    }),
  )
  async uploadResume(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    if (!file) {
      throw new BadRequestException('Arquivo obrigatório no campo "file"');
    }
    return this.resumesService.uploadResume(user.id, file);
  }

  @Get()
  @UseGuards(JwtAuthGuard)
  async listResumes(@CurrentUser() user: AuthenticatedUser) {
    return this.resumesService.listResumes(user.id);
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard)
  async getResume(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.resumesService.getResume(user.id, id);
  }

  @Post(':id/activate')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  async activateResume(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.resumesService.activateResume(user.id, id);
  }

  @Post(':id/reparse')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  async reparseResume(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.resumesService.reparseResume(user.id, id);
  }

  @Patch(':id/extracted')
  @UseGuards(JwtAuthGuard)
  async updateExtractedData(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateExtractedResumeSchema))
    body: UpdateExtractedResumeInput,
  ) {
    return this.resumesService.updateExtractedData(user.id, id, body.parsedData);
  }

  @Post(':id/confirm')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  async confirmResume(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(confirmResumeSchema)) body: ConfirmResumeInput,
  ) {
    return this.resumesService.confirmResume(user.id, id, body);
  }

  @Get(':id/download-url')
  @UseGuards(JwtAuthGuard)
  async getDownloadUrl(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    return this.resumesService.getSignedDownloadUrl(user.id, id);
  }

  @Get(':id/download')
  async downloadResume(
    @Param('id') id: string,
    @Query('token') token: string | undefined,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    let authUserId: string | undefined;
    const cookies = req.cookies as Record<string, string> | undefined;
    const bearer = req.headers.authorization?.startsWith('Bearer ')
      ? req.headers.authorization.slice('Bearer '.length).trim()
      : undefined;
    const jwtToken = cookies?.[SESSION_COOKIE_NAME] ?? bearer;

    if (jwtToken) {
      const user = await this.authService.verifyAccessToken(jwtToken);
      authUserId = user?.id;
    }

    const file = await this.resumesService.downloadResume(id, authUserId, token);
    const safeName = file.originalFileName.replace(/["\r\n]/g, '_');

    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${safeName}"`,
    );
    res.send(file.buffer);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(JwtAuthGuard)
  async softDeleteResume(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ) {
    await this.resumesService.softDeleteResume(user.id, id);
  }
}
