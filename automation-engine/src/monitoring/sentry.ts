import crypto from 'crypto';
import { logger } from './logger.js';

interface SentryDsnParts {
  endpoint: string;
  publicKey: string;
  dsnRaw: string;
}

function parseDsn(dsn: string | undefined): SentryDsnParts | null {
  if (!dsn) return null;
  try {
    const url = new URL(dsn);
    const projectId = url.pathname.replace(/^\//, '');
    if (!url.username || !projectId) return null;
    return {
      endpoint: `${url.protocol}//${url.host}/api/${projectId}/envelope/`,
      publicKey: url.username,
      dsnRaw: dsn,
    };
  } catch {
    return null;
  }
}

const parsedDsn = parseDsn(process.env.SENTRY_DSN);

/**
 * Lightweight zero-dependency Sentry error reporter.
 * Sends error envelopes when SENTRY_DSN is set; no-ops otherwise.
 */
export async function captureException(
  err: unknown,
  context: Record<string, unknown> = {}
): Promise<void> {
  if (!parsedDsn) return;

  try {
    const error = err instanceof Error ? err : new Error(String(err));
    const eventId = crypto.randomUUID().replace(/-/g, '');
    const sentAt = new Date().toISOString();

    const envelopeHeader = JSON.stringify({
      event_id: eventId,
      sent_at: sentAt,
      dsn: parsedDsn.dsnRaw,
    });

    const itemHeader = JSON.stringify({ type: 'event' });
    const payload = JSON.stringify({
      event_id: eventId,
      timestamp: sentAt,
      platform: 'node',
      level: 'error',
      environment: process.env.NODE_ENV || 'development',
      exception: {
        values: [
          {
            type: error.name,
            value: error.message,
            stacktrace: error.stack
              ? { frames: [{ filename: 'automation-engine', function: error.stack.slice(0, 1000) }] }
              : undefined,
          },
        ],
      },
      extra: context,
    });

    const body = `${envelopeHeader}\n${itemHeader}\n${payload}\n`;
    await fetch(parsedDsn.endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-sentry-envelope',
        'X-Sentry-Auth': `Sentry sentry_version=7, sentry_key=${parsedDsn.publicKey}`,
      },
      body,
    });
  } catch (reportErr: any) {
    logger.warn('Failed to send error to Sentry', { error: reportErr?.message });
  }
}
