import { BaseRepository } from './baseRepository.js';
import { CandidateProfile } from '@prisma/client';

export interface CandidateProfileData {
  firstName?: string | null;
  lastName?: string | null;
  email?: string | null;
  phone?: string | null;
  location?: string | null;
  linkedinUrl?: string | null;
  githubUrl?: string | null;
  portfolioUrl?: string | null;
  workAuthorized?: boolean;
  requiresSponsorship?: boolean;
  noticePeriod?: string | null;
  salaryExpectation?: string | null;
}

export class CandidateProfileRepository extends BaseRepository {
  async findByUser(userId: string): Promise<CandidateProfile | null> {
    return this.prisma.candidateProfile.findUnique({ where: { userId } });
  }

  async upsertByUser(userId: string, data: CandidateProfileData): Promise<CandidateProfile> {
    return this.prisma.candidateProfile.upsert({
      where: { userId },
      update: {
        firstName: data.firstName,
        lastName: data.lastName,
        email: data.email,
        phone: data.phone,
        location: data.location,
        linkedinUrl: data.linkedinUrl,
        githubUrl: data.githubUrl,
        portfolioUrl: data.portfolioUrl,
        workAuthorized: data.workAuthorized,
        requiresSponsorship: data.requiresSponsorship,
        noticePeriod: data.noticePeriod,
        salaryExpectation: data.salaryExpectation,
      },
      create: {
        userId,
        firstName: data.firstName,
        lastName: data.lastName,
        email: data.email,
        phone: data.phone,
        location: data.location,
        linkedinUrl: data.linkedinUrl,
        githubUrl: data.githubUrl,
        portfolioUrl: data.portfolioUrl,
        workAuthorized: data.workAuthorized ?? true,
        requiresSponsorship: data.requiresSponsorship ?? false,
        noticePeriod: data.noticePeriod,
        salaryExpectation: data.salaryExpectation,
      },
    });
  }
}
