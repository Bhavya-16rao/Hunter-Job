import { BaseRepository } from './baseRepository.js';

export class UserRepository extends BaseRepository {
  async findById(id: string) {
    return this.prisma.user.findUnique({
      where: { id },
      include: { searchProfile: true, resumes: true },
    });
  }

  async findByEmail(email: string) {
    return this.prisma.user.findUnique({
      where: { email },
      include: { searchProfile: true, resumes: true },
    });
  }

  async create(data: {
    email: string;
    name?: string;
    passwordHash?: string;
    plan?: string;
    verificationToken?: string;
    emailVerified?: Date | null;
    image?: string | null;
  }) {
    return this.prisma.user.create({
      data: {
        email: data.email,
        name: data.name,
        passwordHash: data.passwordHash,
        plan: data.plan ?? 'FREE',
        onboardingCompleted: false,
        verificationToken: data.verificationToken,
        emailVerified: data.emailVerified,
        image: data.image,
      },
    });
  }

  async findByVerificationToken(token: string) {
    return this.prisma.user.findUnique({ where: { verificationToken: token } });
  }

  async markEmailVerified(id: string) {
    return this.prisma.user.update({
      where: { id },
      data: { emailVerified: new Date(), verificationToken: null },
    });
  }

  async setResetToken(id: string, resetToken: string, expiresAt: Date) {
    return this.prisma.user.update({
      where: { id },
      data: { resetToken, resetTokenExpiresAt: expiresAt },
    });
  }

  async findByResetToken(token: string) {
    return this.prisma.user.findUnique({ where: { resetToken: token } });
  }

  async updatePassword(id: string, passwordHash: string) {
    return this.prisma.user.update({
      where: { id },
      data: { passwordHash, resetToken: null, resetTokenExpiresAt: null },
    });
  }

  async setOnboardingCompleted(id: string, completed: boolean = true) {
    return this.prisma.user.update({
      where: { id },
      data: { onboardingCompleted: completed },
    });
  }

  async updatePlan(id: string, plan: string) {
    return this.prisma.user.update({ where: { id }, data: { plan } });
  }
}

