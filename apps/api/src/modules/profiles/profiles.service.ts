import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, prisma } from '@job-search/database';
import type { UpdateProfessionalProfileInput } from '@job-search/shared';

@Injectable()
export class ProfilesService {
  async getMyProfile(userId: string) {
    const profile = await prisma.professionalProfile.findUnique({
      where: { userId },
      include: {
        experiences: { orderBy: { startDate: 'desc' } },
        skills: { orderBy: { name: 'asc' } },
        education: { orderBy: { startDate: 'desc' } },
        certifications: { orderBy: { issuedAt: 'desc' } },
      },
    });

    if (!profile) {
      throw new NotFoundException('Perfil profissional não encontrado');
    }

    return profile;
  }

  async updateMyProfile(
    userId: string,
    input: UpdateProfessionalProfileInput,
  ) {
    const existing = await prisma.professionalProfile.findUnique({
      where: { userId },
      select: { id: true, salaryMin: true, salaryMax: true },
    });

    if (!existing) {
      throw new NotFoundException('Perfil profissional não encontrado');
    }

    const effectiveMin =
      input.salaryMin !== undefined ? input.salaryMin : existing.salaryMin;
    const effectiveMax =
      input.salaryMax !== undefined ? input.salaryMax : existing.salaryMax;

    if (
      effectiveMin !== null &&
      effectiveMax !== null &&
      effectiveMin > effectiveMax
    ) {
      throw new BadRequestException('salaryMin não pode ser maior que salaryMax');
    }

    const data: Prisma.ProfessionalProfileUpdateInput = {
      ...(input.headline !== undefined ? { headline: input.headline } : {}),
      ...(input.summary !== undefined ? { summary: input.summary } : {}),
      ...(input.targetRoles !== undefined ? { targetRoles: input.targetRoles } : {}),
      ...(input.seniorityLevels !== undefined
        ? { seniorityLevels: input.seniorityLevels }
        : {}),
      ...(input.workModalities !== undefined
        ? { workModalities: input.workModalities }
        : {}),
      ...(input.contractTypes !== undefined ? { contractTypes: input.contractTypes } : {}),
      ...(input.salaryMin !== undefined ? { salaryMin: input.salaryMin } : {}),
      ...(input.salaryMax !== undefined ? { salaryMax: input.salaryMax } : {}),
      ...(input.currency !== undefined ? { currency: input.currency } : {}),
      ...(input.location !== undefined ? { location: input.location } : {}),
      ...(input.languages !== undefined
        ? { languages: input.languages as Prisma.InputJsonValue }
        : {}),
    };

    return prisma.professionalProfile.update({
      where: { userId },
      data,
      include: {
        experiences: { orderBy: { startDate: 'desc' } },
        skills: { orderBy: { name: 'asc' } },
        education: { orderBy: { startDate: 'desc' } },
        certifications: { orderBy: { issuedAt: 'desc' } },
      },
    });
  }
}
