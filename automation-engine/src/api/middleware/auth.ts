/**
 * Authentication middleware for the automation-engine API.
 *
 * Verifies X-User-Id from the Next.js server-side proxy and, when
 * INTERNAL_API_SECRET is set, enforces an HMAC-SHA256 request signature
 * (X-Internal-Signature + X-Internal-Timestamp) to prevent direct spoofing.
 */

import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import { UserRepository } from '../../repositories/userRepository.js';
import { env } from '../../config/index.js';

const userRepo = new UserRepository();
const MAX_SIGNATURE_AGE_MS = 5 * 60 * 1000;

export interface AuthenticatedRequest extends Request {
  userId: string;
  userPlan: string;
}

export function signInternalUserId(userId: string, timestamp: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(`${userId}:${timestamp}`).digest('hex');
}

function verifyInternalSignature(
  userId: string,
  signatureHeader: string | undefined,
  timestampHeader: string | undefined,
  secret: string
): boolean {
  if (!signatureHeader || !timestampHeader) return false;
  const ts = Number(timestampHeader);
  if (!Number.isFinite(ts) || Math.abs(Date.now() - ts) > MAX_SIGNATURE_AGE_MS) {
    return false;
  }
  const expected = signInternalUserId(userId, timestampHeader, secret);
  const expectedBuf = Buffer.from(expected, 'utf8');
  const actualBuf = Buffer.from(signatureHeader, 'utf8');
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

export async function requireUserId(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const userId = req.headers['x-user-id'] as string | undefined;

  if (!userId || typeof userId !== 'string' || userId.trim() === '') {
    res.status(401).json({ error: 'Unauthorized: X-User-Id header is required.' });
    return;
  }

  if (env.INTERNAL_API_SECRET) {
    const signature = req.headers['x-internal-signature'] as string | undefined;
    const timestamp = req.headers['x-internal-timestamp'] as string | undefined;
    if (!verifyInternalSignature(userId, signature, timestamp, env.INTERNAL_API_SECRET)) {
      res.status(401).json({ error: 'Unauthorized: invalid internal request signature.' });
      return;
    }
  }

  const user = await userRepo.findById(userId);
  if (!user) {
    res.status(401).json({ error: 'Unauthorized: user not found.' });
    return;
  }

  (req as AuthenticatedRequest).userId = user.id;
  (req as AuthenticatedRequest).userPlan = user.plan;
  next();
}

export function requireAdminKey(req: Request, res: Response, next: NextFunction): void {
  if (!env.ADMIN_API_KEY) {
    if (env.NODE_ENV === 'production') {
      res.status(403).json({ error: 'Admin endpoints require ADMIN_API_KEY in production.' });
      return;
    }
    next();
    return;
  }
  const key =
    (req.headers['x-admin-key'] as string | undefined) ||
    (req.query['key'] as string | undefined);
  if (!key || key !== env.ADMIN_API_KEY) {
    res.status(403).json({ error: 'Forbidden: invalid admin key.' });
    return;
  }
  next();
}
