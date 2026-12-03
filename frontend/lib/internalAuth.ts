import crypto from 'crypto';

export function getBackendUrl(): string {
  return (process.env.AUTOMATION_ENGINE_URL || 'http://localhost:3000').replace(/\/+$/, '');
}

/**
 * Generates server-to-server headers for automation-engine, attaching an
 * HMAC-SHA256 signature when INTERNAL_API_SECRET is configured.
 */
export function signedBackendHeaders(
  userId: string,
  extra: Record<string, string> = {}
): Record<string, string> {
  const headers: Record<string, string> = {
    'X-User-Id': userId,
    ...extra,
  };

  const secret = process.env.INTERNAL_API_SECRET;
  if (secret) {
    const timestamp = String(Date.now());
    const signature = crypto
      .createHmac('sha256', secret)
      .update(`${userId}:${timestamp}`)
      .digest('hex');
    headers['X-Internal-Timestamp'] = timestamp;
    headers['X-Internal-Signature'] = signature;
  }

  return headers;
}
