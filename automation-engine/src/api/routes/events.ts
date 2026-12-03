import { Router, Request, Response } from 'express';
import { requireUserId, AuthenticatedRequest } from '../middleware/auth.js';
import { createUserEventSubscriber } from '../../queue/events.js';

const router = Router();

/**
 * GET /api/me/events
 * Server-Sent Events stream for real-time pipeline progress per user.
 */
router.get('/', requireUserId, (req: Request, res: Response) => {
  const { userId } = req as AuthenticatedRequest;

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  res.write(`data: ${JSON.stringify({ type: 'connected', stage: 'system', message: 'Live updates connected', timestamp: new Date().toISOString() })}\n\n`);

  const unsubscribe = createUserEventSubscriber(userId, (event) => {
    res.write(`data: ${JSON.stringify(event)}\n\n`);
  });

  const keepAlive = setInterval(() => {
    res.write(': keepalive\n\n');
  }, 20000);

  req.on('close', () => {
    clearInterval(keepAlive);
    unsubscribe().catch(() => {});
    res.end();
  });
});

export default router;
