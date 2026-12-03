import crypto from 'crypto';
import { Router, Request, Response } from 'express';
import { UserRepository } from '../../repositories/userRepository.js';
import { CandidateProfileRepository } from '../../repositories/candidateProfileRepository.js';
import { rateLimit } from '../middleware/rateLimit.js';
import { emailSender } from '../../notifications/emailSender.js';
import { env } from '../../config/index.js';
import bcrypt from 'bcryptjs';

const router = Router();
const userRepo = new UserRepository();
const candidateRepo = new CandidateProfileRepository();

const authLimiter = rateLimit({
  windowSeconds: 60,
  maxRequests: 15,
  prefix: 'auth',
});

/**
 * POST /api/auth/signup
 */
router.post('/signup', authLimiter, async (req: Request, res: Response) => {
  const { email, name, password } = req.body as {
    email?: string;
    name?: string;
    password?: string;
  };

  if (!email || !password) {
    res.status(400).json({ error: 'email and password are required.' });
    return;
  }

  if (password.length < 8) {
    res.status(400).json({ error: 'Password must be at least 8 characters.' });
    return;
  }

  try {
    const existing = await userRepo.findByEmail(email);
    if (existing) {
      res.status(409).json({ error: 'A user with this email already exists.' });
      return;
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const verificationToken = crypto.randomBytes(32).toString('hex');
    const user = await userRepo.create({
      email,
      name,
      passwordHash,
      plan: 'FREE',
      verificationToken,
    });

    // Seed CandidateProfile name/email from signup
    const parts = (name || '').trim().split(/\s+/);
    await candidateRepo
      .upsertByUser(user.id, {
        firstName: parts[0] || null,
        lastName: parts.slice(1).join(' ') || null,
        email,
      })
      .catch(() => {});

    // Best-effort verification email
    const verifyUrl = `${env.FRONTEND_URL.replace(/\/+$/, '')}/verify-email?token=${verificationToken}`;
    emailSender
      .sendTransactional(
        email,
        'Verify your AI Job Agent email',
        `<p>Welcome to AI Job Agent!</p><p>Click to verify your email: <a href="${verifyUrl}">${verifyUrl}</a></p>`
      )
      .catch((e) => console.warn('[AuthRoute] Verification email failed:', e.message));

    res.status(201).json({
      id: user.id,
      email: user.email,
      name: user.name,
      plan: user.plan,
      onboardingCompleted: false,
      createdAt: user.createdAt,
    });
  } catch (err: any) {
    console.error('[AuthRoute] Signup failed:', err);
    res.status(500).json({ error: err.message });
  }
});

/**
 * POST /api/auth/login
 */
router.post('/login', authLimiter, async (req: Request, res: Response) => {
  const { email, password } = req.body as { email?: string; password?: string };

  if (!email || !password) {
    res.status(400).json({ error: 'email and password are required.' });
    return;
  }

  try {
    const user = await userRepo.findByEmail(email);
    if (!user || !user.passwordHash) {
      res.status(401).json({ error: 'Invalid credentials.' });
      return;
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      res.status(401).json({ error: 'Invalid credentials.' });
      return;
    }

    const isOnboarded = Boolean(
      user.onboardingCompleted || (user.searchProfile && user.searchProfile.titles.length > 0)
    );

    res.json({
      id: user.id,
      email: user.email,
      name: user.name,
      plan: user.plan,
      emailVerified: Boolean(user.emailVerified),
      onboardingCompleted: isOnboarded,
    });
  } catch (err: any) {
    console.error('[AuthRoute] Login failed:', err);
    res.status(500).json({ error: err.message });
  }
});

/**
 * POST /api/auth/oauth
 * Upsert an OAuth user (Google / GitHub) so NextAuth attaches a DB userId & plan.
 */
router.post('/oauth', async (req: Request, res: Response) => {
  const { email, name, image } = req.body as {
    email?: string;
    name?: string;
    image?: string;
  };
  if (!email) {
    res.status(400).json({ error: 'email is required.' });
    return;
  }
  try {
    let user = await userRepo.findByEmail(email);
    if (!user) {
      const created = await userRepo.create({
        email,
        name,
        image,
        emailVerified: new Date(),
        plan: 'FREE',
      });
      const parts = (name || '').trim().split(/\s+/);
      await candidateRepo
        .upsertByUser(created.id, {
          firstName: parts[0] || null,
          lastName: parts.slice(1).join(' ') || null,
          email,
        })
        .catch(() => {});
      user = await userRepo.findById(created.id);
    }

    const isOnboarded = Boolean(
      user!.onboardingCompleted || (user!.searchProfile && user!.searchProfile.titles.length > 0)
    );

    res.json({
      id: user!.id,
      email: user!.email,
      name: user!.name,
      plan: user!.plan,
      onboardingCompleted: isOnboarded,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * POST /api/auth/verify-email
 */
router.post('/verify-email', async (req: Request, res: Response) => {
  const { token } = req.body as { token?: string };
  if (!token) {
    res.status(400).json({ error: 'Verification token is required.' });
    return;
  }
  try {
    const user = await userRepo.findByVerificationToken(token);
    if (!user) {
      res.status(400).json({ error: 'Invalid or expired verification token.' });
      return;
    }
    await userRepo.markEmailVerified(user.id);
    res.json({ success: true, message: 'Email verified successfully.' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * POST /api/auth/forgot-password
 */
router.post('/forgot-password', authLimiter, async (req: Request, res: Response) => {
  const { email } = req.body as { email?: string };
  if (!email) {
    res.status(400).json({ error: 'Email is required.' });
    return;
  }
  try {
    const user = await userRepo.findByEmail(email);
    if (user) {
      const resetToken = crypto.randomBytes(32).toString('hex');
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
      await userRepo.setResetToken(user.id, resetToken, expiresAt);

      const resetUrl = `${env.FRONTEND_URL.replace(/\/+$/, '')}/reset-password?token=${resetToken}`;
      await emailSender
        .sendTransactional(
          email,
          'Reset your AI Job Agent password',
          `<p>Reset your password using this link (expires in 1 hour):</p><p><a href="${resetUrl}">${resetUrl}</a></p>`
        )
        .catch((e) => console.warn('[AuthRoute] Reset email failed:', e.message));
    }
    // Always return success to prevent email enumeration
    res.json({
      success: true,
      message: 'If an account exists for that email, a reset link has been sent.',
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * POST /api/auth/reset-password
 */
router.post('/reset-password', authLimiter, async (req: Request, res: Response) => {
  const { token, password } = req.body as { token?: string; password?: string };
  if (!token || !password || password.length < 8) {
    res.status(400).json({ error: 'Valid token and password (min 8 chars) are required.' });
    return;
  }
  try {
    const user = await userRepo.findByResetToken(token);
    if (!user || !user.resetTokenExpiresAt || user.resetTokenExpiresAt < new Date()) {
      res.status(400).json({ error: 'Invalid or expired reset token.' });
      return;
    }
    const passwordHash = await bcrypt.hash(password, 12);
    await userRepo.updatePassword(user.id, passwordHash);
    res.json({ success: true, message: 'Password updated successfully. You can now sign in.' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
