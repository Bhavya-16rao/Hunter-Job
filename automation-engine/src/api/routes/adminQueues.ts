import { Router, Request, Response } from 'express';
import { requireAdminKey } from '../middleware/auth.js';
import {
  scrapeQueue,
  aiQueue,
  tailorQueue,
  applyQueue,
  notificationQueue,
  deadLetterQueue,
} from '../../queue/jobQueues.js';

const router = Router();

const queueMap = {
  scrape: scrapeQueue,
  ai: aiQueue,
  tailor: tailorQueue,
  apply: applyQueue,
  notification: notificationQueue,
  dlq: deadLetterQueue,
} as const;

type QueueKey = keyof typeof queueMap;

/**
 * GET /api/admin/queues
 * Returns live BullMQ counts and failed/DLQ jobs.
 */
router.get('/api/admin/queues', requireAdminKey, async (_req: Request, res: Response) => {
  try {
    const entries = await Promise.all(
      (Object.keys(queueMap) as QueueKey[]).map(async (key) => {
        const q = queueMap[key];
        const counts = await q.getJobCounts('waiting', 'active', 'delayed', 'failed', 'completed');
        const failedJobs = await q.getJobs(['failed', 'waiting'], 0, 20);
        return [
          key,
          {
            name: q.name,
            counts,
            jobs: failedJobs.map((j) => ({
              id: j.id,
              name: j.name,
              failedReason: j.failedReason,
              attemptsMade: j.attemptsMade,
              data: j.data,
              timestamp: j.timestamp,
            })),
          },
        ];
      })
    );

    res.json(Object.fromEntries(entries));
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * POST /api/admin/queues/:queue/retry/:jobId
 */
router.post('/api/admin/queues/:queue/retry/:jobId', requireAdminKey, async (req: Request, res: Response) => {
  const queueKey = req.params['queue'] as QueueKey;
  const jobId = req.params['jobId'] as string;
  const q = queueMap[queueKey];
  if (!q) {
    res.status(404).json({ error: 'Queue not found' });
    return;
  }
  try {
    const job = await q.getJob(jobId);
    if (!job) {
      res.status(404).json({ error: 'Job not found' });
      return;
    }
    await job.retry();
    res.json({ success: true, message: `Job ${jobId} re-queued.` });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * GET /admin/queues
 * Lightweight built-in Queue Inspector UI (no extra dependencies).
 */
router.get('/admin/queues', requireAdminKey, async (_req: Request, res: Response) => {
  const stats = await Promise.all(
    (Object.keys(queueMap) as QueueKey[]).map(async (key) => {
      const q = queueMap[key];
      const counts = await q.getJobCounts('waiting', 'active', 'delayed', 'failed', 'completed');
      return { key, name: q.name, counts };
    })
  );

  const rows = stats
    .map(
      (s) =>
        `<tr><td><strong>${s.name}</strong></td><td>${s.counts.waiting ?? 0}</td><td>${s.counts.active ?? 0}</td><td>${s.counts.delayed ?? 0}</td><td>${s.counts.failed ?? 0}</td><td>${s.counts.completed ?? 0}</td></tr>`
    )
    .join('');

  res.setHeader('Content-Type', 'text/html');
  res.send(`<!doctype html>
<html><head><title>Queue Monitor</title>
<style>body{font-family:system-ui,sans-serif;padding:32px;background:#f8fafc;color:#1e293b}
table{border-collapse:collapse;width:100%;max-width:860px;background:#fff;border-radius:8px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,.08)}
th,td{padding:12px 16px;border-bottom:1px solid #e2e8f0;text-align:left}th{background:#f1f5f9}</style>
</head><body>
<h1>BullMQ Queue &amp; Dead-Letter Monitor</h1>
<table><thead><tr><th>Queue</th><th>Waiting</th><th>Active</th><th>Delayed</th><th>Failed</th><th>Completed</th></tr></thead>
<tbody>${rows}</tbody></table>
</body></html>`);
});

export default router;
