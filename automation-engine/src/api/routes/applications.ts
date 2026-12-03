import { Router, Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import { requireUserId, AuthenticatedRequest } from '../middleware/auth.js';
import { ApplicationRepository } from '../../repositories/applicationRepository.js';
import { ResumeRepository } from '../../repositories/resumeRepository.js';
import { brainEngineClient } from '../../clients/brainEngineClient.js';
import {
  persistGeneratedArtifacts,
  ensureLocalArtifact,
  saveSinglePdfArtifact,
  ensureLocalScreenshot,
} from '../../storage/artifactStorage.js';
import { applyQueue } from '../../queue/jobQueues.js';
import { prisma, env } from '../../config/index.js';

const router = Router();
const appRepo = new ApplicationRepository();
const resumeRepo = new ResumeRepository();

/**
 * GET /api/me/applications
 * Returns all applications for the authenticated user with job + company details.
 */
router.get('/', requireUserId, async (req: Request, res: Response) => {
  const { userId } = req as AuthenticatedRequest;
  try {
    const apps = await appRepo.findByUserId(userId);
    res.json(
      apps.map((a) => ({
        id: a.id,
        status: a.status,
        pipelineStage: a.pipelineStage,
        notes: a.notes,
        appliedAt: a.appliedAt,
        createdAt: a.createdAt,
        errorDetails: a.errorDetails,
        hasResumeArtifact: Boolean(a.resumePath),
        hasCoverLetterArtifact: Boolean(a.coverLetterPath),
        hasScreenshot: Boolean(a.screenshotPath || a.screenshotKey),
        job: {
          id: a.job.id,
          title: a.job.title,
          url: a.job.url,
          location: a.job.location,
          salary: a.job.salary,
          score: a.score ?? a.job.score,
          fitExplanation: a.fitExplanation ?? a.job.fitExplanation,
          keyMatches: a.keyMatches ?? [],
          missingKeywords: a.missingKeywords ?? [],
          company: { name: a.job.company.name },
          // Signal to the frontend that this is a LinkedIn job requiring manual submission
          isLinkedIn: a.job.url.toLowerCase().includes('linkedin.com'),
        },
      }))
    );
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/me/applications/:id
 * Returns a single application (scoped to authenticated user).
 */
router.get('/:id', requireUserId, async (req: Request, res: Response) => {
  const { userId } = req as AuthenticatedRequest;
  const id = req.params['id'] as string;
  try {
    const app = await appRepo.findById(id);
    if (!app || app.userId !== userId) {
      res.status(404).json({ error: 'Application not found.' });
      return;
    }
    res.json(app);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/me/applications/:jobId/artifacts/:type
 * Streams the generated resume or cover letter PDF for a given application,
 * scoped to the authenticated user. `type` must be "resume" or "cover-letter".
 */
router.get('/:jobId/artifacts/:type', requireUserId, async (req: Request, res: Response) => {
  const { userId } = req as AuthenticatedRequest;
  const idOrJobId = req.params['jobId'] as string;
  const type = req.params['type'] as string;

  if (type !== 'resume' && type !== 'cover-letter') {
    res.status(400).json({ error: 'type must be "resume" or "cover-letter".' });
    return;
  }

  try {
    // 1. Find application by (userId, jobId) or directly by application id
    let app = await appRepo.findByUserAndJobId(userId, idOrJobId);
    if (!app) {
      const byAppId = await appRepo.findById(idOrJobId);
      if (byAppId && byAppId.userId === userId) {
        app = byAppId;
      }
    }

    if (!app) {
      res.status(404).json({ error: 'Application not found.' });
      return;
    }

    // 2. Restore from S3 if missing locally; regenerate on-demand if not in S3 either
    let filePath = await ensureLocalArtifact(
      app.job.id,
      type,
      type === 'resume' ? app.resumePath : app.coverLetterPath
    );

    if (!filePath) {
      console.log(
        `📄 [Artifacts] File missing on disk and S3 for job "${app.job.title}" (${app.job.id}). Regenerating on-demand via brain-engine...`
      );

      try {
        const activeResume = await resumeRepo.findActiveByUser(userId);
        const resumeText = (activeResume?.content || activeResume?.parsedText || '').trim();
        if (!resumeText) {
          res.status(400).json({ error: 'No active uploaded resume found. Please upload a resume first.' });
          return;
        }

        const targetStoragePath = path.join(env.STORAGE_DIR, 'applications', app.job.id);
        fs.mkdirSync(targetStoragePath, { recursive: true });

        const result = await brainEngineClient.generateArtifacts({
          job_title: app.job.title,
          company_name: app.job.company.name,
          job_description: app.job.description,
          resume_content: resumeText,
          output_dir: targetStoragePath,
        });

        const persisted = await persistGeneratedArtifacts(app.job.id, result);

        // Persist newly generated paths & markdowns in DB
        await appRepo.updateStatus(userId, app.job.id, app.status as any, {
          resumePath: persisted.resumePath,
          coverLetterPath: persisted.coverLetterPath,
          tailoredResumeMd: result.tailored_resume_markdown,
          coverLetterMd: result.cover_letter_markdown,
        });

        filePath = type === 'resume' ? persisted.resumePath : persisted.coverLetterPath;
      } catch (genErr: any) {
        console.error('[Artifacts] On-demand regeneration failed:', genErr.message);
        res.status(500).json({ error: `Could not generate artifact: ${genErr.message}` });
        return;
      }
    }

    // 3. Serve the PDF
    const resolved = path.resolve(filePath!);
    if (!fs.existsSync(resolved)) {
      res.status(404).json({ error: 'Artifact file is missing on disk.' });
      return;
    }

    const filename = `${type}-${app.job.title.replace(/[^a-z0-9]+/gi, '_')}.pdf`;
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
    res.setHeader('Content-Type', 'application/pdf');
    fs.createReadStream(resolved).pipe(res);
  } catch (err: any) {
    console.error('[Artifacts] Error serving artifact:', err);
    res.status(500).json({ error: err.message });
  }
});

/**
 * POST /api/me/jobs/:jobId/approve
 * Manually enqueue a READY LinkedIn job for manual apply (human review gate).
 * For LinkedIn jobs this just confirms the user has reviewed — they still submit
 * manually through LinkedIn's own UI.
 */
router.post('/approve/:jobId', requireUserId, async (req: Request, res: Response) => {
  const { userId } = req as AuthenticatedRequest;
  const jobId = req.params['jobId'] as string;
  try {
    const app = await appRepo.findByUserAndJobId(userId, jobId);
    if (!app) {
      res.status(404).json({ error: 'Application not found.' });
      return;
    }
    if (app.status !== 'READY') {
      res.status(400).json({ error: `Application is in status "${app.status}", not READY.` });
      return;
    }

    // For non-LinkedIn jobs: enqueue to the apply worker
    const isLinkedIn = app.job.url.toLowerCase().includes('linkedin.com');
    if (!isLinkedIn) {
      await applyQueue.add(`apply-submission-${jobId}`, { jobId, userId });
      res.json({ success: true, queued: true, message: 'Enqueued for auto-apply.' });
    } else {
      // LinkedIn: just mark as acknowledged — user submits manually via LinkedIn
      res.json({
        success: true,
        queued: false,
        message: 'LinkedIn job acknowledged. Please submit manually at the job URL.',
        jobUrl: app.job.url,
      });
    }
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

const ALLOWED_STAGES = ['TRACKED', 'APPLIED', 'SCREENING', 'INTERVIEW', 'OFFER', 'REJECTED'];

/**
 * PATCH /api/me/applications/:id/crm
 * Update CRM pipeline stage and user notes.
 */
router.patch('/:id/crm', requireUserId, async (req: Request, res: Response) => {
  const { userId } = req as AuthenticatedRequest;
  const id = req.params['id'] as string;
  const { pipelineStage, notes } = req.body as {
    pipelineStage?: string;
    notes?: string | null;
  };

  if (pipelineStage !== undefined && !ALLOWED_STAGES.includes(pipelineStage)) {
    res.status(400).json({ error: `Invalid pipelineStage. Allowed: ${ALLOWED_STAGES.join(', ')}` });
    return;
  }

  try {
    const app = await appRepo.findById(id);
    if (!app || app.userId !== userId) {
      res.status(404).json({ error: 'Application not found.' });
      return;
    }
    const updated = await appRepo.updateCrm(userId, id, { pipelineStage, notes });
    res.json(updated);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/me/applications/:jobId/documents
 * Returns editable tailored resume and cover letter markdown.
 */
router.get('/:jobId/documents', requireUserId, async (req: Request, res: Response) => {
  const { userId } = req as AuthenticatedRequest;
  const jobId = req.params['jobId'] as string;
  try {
    const app = await appRepo.findByUserAndJobId(userId, jobId);
    if (!app) {
      res.status(404).json({ error: 'Application not found.' });
      return;
    }

    if (!app.tailoredResumeMd && !app.coverLetterMd) {
      const activeResume = await resumeRepo.findActiveByUser(userId);
      const resumeText = (activeResume?.content || activeResume?.parsedText || '').trim();
      if (!resumeText) {
        res.status(400).json({ error: 'No active resume uploaded.' });
        return;
      }
      const result = await brainEngineClient.generateArtifacts({
        job_title: app.job.title,
        company_name: app.job.company.name,
        job_description: app.job.description,
        resume_content: resumeText,
      });
      const persisted = await persistGeneratedArtifacts(app.job.id, result);
      await appRepo.updateStatus(userId, app.job.id, app.status as any, {
        resumePath: persisted.resumePath,
        coverLetterPath: persisted.coverLetterPath,
        tailoredResumeMd: result.tailored_resume_markdown,
        coverLetterMd: result.cover_letter_markdown,
      });
      res.json({
        tailoredResumeMd: result.tailored_resume_markdown,
        coverLetterMd: result.cover_letter_markdown,
      });
      return;
    }

    res.json({
      tailoredResumeMd: app.tailoredResumeMd || '',
      coverLetterMd: app.coverLetterMd || '',
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * PUT /api/me/applications/:jobId/documents
 * Save edited markdown and recompile the PDF via brain-engine.
 */
router.put('/:jobId/documents', requireUserId, async (req: Request, res: Response) => {
  const { userId } = req as AuthenticatedRequest;
  const jobId = req.params['jobId'] as string;
  const { docType, markdownContent } = req.body as {
    docType?: 'resume' | 'cover-letter';
    markdownContent?: string;
  };

  if ((docType !== 'resume' && docType !== 'cover-letter') || !markdownContent?.trim()) {
    res.status(400).json({ error: 'docType ("resume" | "cover-letter") and markdownContent are required.' });
    return;
  }

  try {
    const app = await appRepo.findByUserAndJobId(userId, jobId);
    if (!app) {
      res.status(404).json({ error: 'Application not found.' });
      return;
    }

    const compiled = await brainEngineClient.recompilePdf({
      markdown_content: markdownContent,
      doc_type: docType,
      job_title: app.job.title,
      company_name: app.job.company.name,
    });

    const currentPath = docType === 'resume' ? app.resumePath : app.coverLetterPath;
    const savedPath = await saveSinglePdfArtifact(jobId, docType, compiled.pdf_base64, currentPath);

    await appRepo.updateStatus(
      userId,
      jobId,
      app.status as any,
      docType === 'resume'
        ? { resumePath: savedPath, tailoredResumeMd: markdownContent }
        : { coverLetterPath: savedPath, coverLetterMd: markdownContent }
    );

    res.json({ success: true, filePath: savedPath });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /api/me/applications/:jobId/screenshot
 * Stream submission proof screenshot from local disk or S3.
 */
router.get('/:jobId/screenshot', requireUserId, async (req: Request, res: Response) => {
  const { userId } = req as AuthenticatedRequest;
  const jobId = req.params['jobId'] as string;
  try {
    const app = await appRepo.findByUserAndJobId(userId, jobId);
    if (!app) {
      res.status(404).json({ error: 'Application not found.' });
      return;
    }
    const localShot = await ensureLocalScreenshot(jobId, app.screenshotPath, app.screenshotKey);
    if (!localShot) {
      res.status(404).json({ error: 'Submission proof screenshot not available.' });
      return;
    }
    res.setHeader('Content-Type', 'image/png');
    fs.createReadStream(localShot).pipe(res);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
