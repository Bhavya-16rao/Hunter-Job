import { BaseRepository } from './baseRepository.js';
import { SearchProfile } from '@prisma/client';

export interface SearchProfileData {
  titles?: string[];
  locations?: string[];
  boards?: string[];
  remoteOnly?: boolean;
  minSalary?: number | null;
  experienceLevel?: string | null;
  scheduleEnabled?: boolean;
  scheduleCron?: string;
  digestEnabled?: boolean;
  webhookUrl?: string | null;
}

export class SearchProfileRepository extends BaseRepository {
  async findByUser(userId: string): Promise<SearchProfile | null> {
    return this.prisma.searchProfile.findUnique({ where: { userId } });
  }

  async findAllScheduled(): Promise<SearchProfile[]> {
    return this.prisma.searchProfile.findMany({
      where: { scheduleEnabled: true },
    });
  }

  async upsertByUser(userId: string, data: SearchProfileData): Promise<SearchProfile> {
    return this.prisma.searchProfile.upsert({
      where: { userId },
      update: {
        titles: data.titles,
        locations: data.locations,
        boards: data.boards,
        remoteOnly: data.remoteOnly,
        minSalary: data.minSalary,
        experienceLevel: data.experienceLevel,
        scheduleEnabled: data.scheduleEnabled,
        scheduleCron: data.scheduleCron,
        digestEnabled: data.digestEnabled,
        webhookUrl: data.webhookUrl,
      },
      create: {
        userId,
        titles: data.titles ?? [],
        locations: data.locations ?? [],
        boards: data.boards ?? [],
        remoteOnly: data.remoteOnly ?? false,
        minSalary: data.minSalary,
        experienceLevel: data.experienceLevel,
        scheduleEnabled: data.scheduleEnabled ?? false,
        scheduleCron: data.scheduleCron ?? '0 8 * * *',
        digestEnabled: data.digestEnabled ?? true,
        webhookUrl: data.webhookUrl ?? null,
      },
    });
  }
}
