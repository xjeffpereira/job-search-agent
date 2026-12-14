import { Injectable, NotFoundException } from '@nestjs/common';
import { prisma } from '@job-search/database';
import type { PublicUser, UpdateUserProfileInput } from '@job-search/shared';

@Injectable()
export class UsersService {
  private toPublicUser(user: {
    id: string;
    email: string;
    name: string;
    lgpdConsentAt: Date | null;
    aiDataDisclosureAcceptedAt: Date | null;
    createdAt: Date;
  }): PublicUser {
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      lgpdConsentAt: user.lgpdConsentAt ? user.lgpdConsentAt.toISOString() : null,
      aiDataDisclosureAcceptedAt: user.aiDataDisclosureAcceptedAt
        ? user.aiDataDisclosureAcceptedAt.toISOString()
        : null,
      createdAt: user.createdAt.toISOString(),
    };
  }

  async getProfile(userId: string): Promise<PublicUser> {
    const user = await prisma.user.findFirst({
      where: { id: userId, deletedAt: null },
    });

    if (!user) {
      throw new NotFoundException('Usuário não encontrado');
    }

    return this.toPublicUser(user);
  }

  async updateProfile(
    userId: string,
    input: UpdateUserProfileInput,
  ): Promise<PublicUser> {
    const updated = await prisma.user.update({
      where: { id: userId },
      data: { name: input.name },
    });

    return this.toPublicUser(updated);
  }
}
