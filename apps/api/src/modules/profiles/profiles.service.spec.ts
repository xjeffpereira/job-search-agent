import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { prisma } from '@job-search/database';
import { ProfilesService } from './profiles.service';

describe('ProfilesService', () => {
  let service: ProfilesService;

  beforeEach(() => {
    service = new ProfilesService();
    vi.restoreAllMocks();
  });

  it('queries professionalProfile strictly scoped by authenticated userId', async () => {
    const findUniqueSpy = vi
      .spyOn(prisma.professionalProfile, 'findUnique')
      .mockResolvedValueOnce({ id: 'prof-1', userId: 'user-1' } as never);

    const profile = await service.getMyProfile('user-1');
    expect(profile.userId).toBe('user-1');
    expect(findUniqueSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 'user-1' },
      }),
    );
  });

  it('throws NotFoundException when user has no professional profile', async () => {
    vi.spyOn(prisma.professionalProfile, 'findUnique').mockResolvedValueOnce(null);

    await expect(service.getMyProfile('missing-user')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('rejects partial salary update when new salaryMin exceeds stored salaryMax', async () => {
    vi.spyOn(prisma.professionalProfile, 'findUnique').mockResolvedValueOnce({
      id: 'prof-1',
      salaryMin: 6353,
      salaryMax: 8453,
    } as never);

    await expect(
      service.updateMyProfile('user-1', { salaryMin: 12000 }),
    ).rejects.toThrow(BadRequestException);
  });
});
