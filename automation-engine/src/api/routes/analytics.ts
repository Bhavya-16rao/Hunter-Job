import { Router, Request, Response } from 'express';
import { requireUserId, AuthenticatedRequest } from '../middleware/auth.js';
import { ApplicationRepository } from '../../repositories/applicationRepository.js';

const router = Router();
const appRepo = new ApplicationRepository();

/**
 * GET /api/me/analytics
 * Returns funnel counts, CRM stage breakdown, and average fit score.
 */
router.get('/', requireUserId, async (req: Request, res: Response) => {
  const { userId } = req as AuthenticatedRequest;
  try {
    const apps = await appRepo.findByUserId(userId);
    const total = apps.length;
    const scores = apps
      .map((a) => a.score ?? a.job.score)
      .filter((s): s is number => typeof s === 'number');

    const avgScore =
      scores.length > 0
        ? Math.round((scores.reduce((acc, s) => acc + s, 0) / scores.length) * 10) / 10
        : 0;

    const stageCounts: Record<string, number> = {
      TRACKED: 0,
      APPLIED: 0,
      SCREENING: 0,
      INTERVIEW: 0,
      OFFER: 0,
      REJECTED: 0,
    };

    const statusCounts: Record<string, number> = {};
    for (const app of apps) {
      stageCounts[app.pipelineStage] = (stageCounts[app.pipelineStage] || 0) + 1;
      statusCounts[app.status] = (statusCounts[app.status] || 0) + 1;
    }

    const appliedCount = apps.filter(
      (a) => a.status === 'APPLIED' || ['APPLIED', 'SCREENING', 'INTERVIEW', 'OFFER'].includes(a.pipelineStage)
    ).length;
    const interviewCount = stageCounts.INTERVIEW + stageCounts.OFFER;
    const interviewRate = appliedCount > 0 ? Math.round((interviewCount / appliedCount) * 100) : 0;

    res.json({
      total,
      avgScore,
      appliedCount,
      interviewCount,
      interviewRate,
      stageCounts,
      statusCounts,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
