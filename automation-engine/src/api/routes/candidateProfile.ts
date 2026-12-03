import { Router, Request, Response } from 'express';
import { requireUserId, AuthenticatedRequest } from '../middleware/auth.js';
import { CandidateProfileRepository } from '../../repositories/candidateProfileRepository.js';

const router = Router();
const candidateRepo = new CandidateProfileRepository();

/**
 * GET /api/me/candidate-profile
 */
router.get('/', requireUserId, async (req: Request, res: Response) => {
  const { userId } = req as AuthenticatedRequest;
  try {
    const profile = await candidateRepo.findByUser(userId);
    res.json(
      profile ?? {
        firstName: '',
        lastName: '',
        email: '',
        phone: '',
        location: '',
        linkedinUrl: '',
        githubUrl: '',
        portfolioUrl: '',
        workAuthorized: true,
        requiresSponsorship: false,
        noticePeriod: '',
        salaryExpectation: '',
      }
    );
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * PUT /api/me/candidate-profile
 */
router.put('/', requireUserId, async (req: Request, res: Response) => {
  const { userId } = req as AuthenticatedRequest;
  try {
    const body = req.body ?? {};
    const profile = await candidateRepo.upsertByUser(userId, {
      firstName: body.firstName ?? null,
      lastName: body.lastName ?? null,
      email: body.email ?? null,
      phone: body.phone ?? null,
      location: body.location ?? null,
      linkedinUrl: body.linkedinUrl ?? null,
      githubUrl: body.githubUrl ?? null,
      portfolioUrl: body.portfolioUrl ?? null,
      workAuthorized:
        typeof body.workAuthorized === 'boolean' ? body.workAuthorized : undefined,
      requiresSponsorship:
        typeof body.requiresSponsorship === 'boolean' ? body.requiresSponsorship : undefined,
      noticePeriod: body.noticePeriod ?? null,
      salaryExpectation: body.salaryExpectation ?? null,
    });
    res.json(profile);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
