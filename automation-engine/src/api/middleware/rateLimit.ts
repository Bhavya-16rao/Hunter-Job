import { Request, Response, NextFunction } from 'express';
import { redisConnection } from '../../queue/connection.js';

interface RateLimitOptions {
  windowSeconds: number;
  maxRequests: number;
  prefix: string;
}

/**
 * Redis-backed fixed-window rate limiter. Fails open if Redis is temporarily
 * unreachable so transient cache errors don't lock users out.
 */
export function rateLimit({ windowSeconds, maxRequests, prefix }: RateLimitOptions) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const forwarded = (req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim();
      const ip = forwarded || req.ip || 'unknown';
      const bucket = Math.floor(Date.now() / (windowSeconds * 1000));
      const key = `ratelimit:${prefix}:${ip}:${bucket}`;

      const count = await redisConnection.incr(key);
      if (count === 1) {
        await redisConnection.expire(key, windowSeconds);
      }

      res.setHeader('X-RateLimit-Limit', String(maxRequests));
      res.setHeader('X-RateLimit-Remaining', String(Math.max(0, maxRequests - count)));

      if (count > maxRequests) {
        res.status(429).json({
          error: 'Too many requests. Please wait a minute and try again.',
        });
        return;
      }
    } catch {
      // Fail open on Redis hiccup
    }
    next();
  };
}
