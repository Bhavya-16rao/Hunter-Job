import { Redis } from 'ioredis';
import { redisConnection } from './connection.js';

export interface PipelineEvent {
  type: 'stage' | 'job_update' | 'done' | 'error';
  stage: 'scrape' | 'evaluate' | 'tailor' | 'apply' | 'system';
  message: string;
  jobId?: string;
  status?: string;
  timestamp: string;
}

function channelForUser(userId: string): string {
  return `pipeline:events:${userId}`;
}

export async function publishPipelineEvent(
  userId: string | undefined,
  event: Omit<PipelineEvent, 'timestamp'>
): Promise<void> {
  if (!userId) return;
  try {
    const payload: PipelineEvent = {
      ...event,
      timestamp: new Date().toISOString(),
    };
    await redisConnection.publish(channelForUser(userId), JSON.stringify(payload));
  } catch {
    // Non-fatal: SSE subscribers simply miss an update
  }
}

export function createUserEventSubscriber(
  userId: string,
  onEvent: (event: PipelineEvent) => void
): () => Promise<void> {
  const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';
  const sub = new Redis(redisUrl, {
    maxRetriesPerRequest: null,
    ...(redisUrl.startsWith('rediss://') ? { tls: {} } : {}),
  });

  const channel = channelForUser(userId);
  sub.subscribe(channel).catch(() => {});
  sub.on('message', (_ch, msg) => {
    try {
      onEvent(JSON.parse(msg) as PipelineEvent);
    } catch {
      // Ignore malformed event
    }
  });

  return async () => {
    await sub.unsubscribe(channel).catch(() => {});
    await sub.quit().catch(() => {});
  };
}
