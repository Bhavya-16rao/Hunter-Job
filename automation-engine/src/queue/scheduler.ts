import { SearchProfile } from '@prisma/client';
import { scrapeQueue } from './jobQueues.js';
import { SearchProfileRepository } from '../repositories/searchProfileRepository.js';
import { PLAN_LIMITS, isValidPlan } from '../config/plans.js';
import { UserRepository } from '../repositories/userRepository.js';

const searchProfileRepo = new SearchProfileRepository();
const userRepo = new UserRepository();

function repeatableJobId(userId: string): string {
  return `scheduled-search-${userId}`;
}

export async function syncUserSearchSchedule(
  userId: string,
  profile: SearchProfile
): Promise<void> {
  const jobId = repeatableJobId(userId);
  try {
    const existing = await scrapeQueue.getRepeatableJobs();
    for (const r of existing) {
      if (r.id === jobId || r.name === jobId) {
        await scrapeQueue.removeRepeatableByKey(r.key);
      }
    }

    if (!profile.scheduleEnabled || !profile.titles || profile.titles.length === 0) {
      return;
    }

    const user = await userRepo.findById(userId);
    const plan = user && isValidPlan(user.plan) ? user.plan : 'FREE';
    const limit = PLAN_LIMITS[plan].maxResultsPerBoard;

    await scrapeQueue.add(
      jobId,
      {
        boards: profile.boards.length ? profile.boards : ['greenhouse', 'lever', 'remoteok', 'indeed'],
        searchQueries: profile.titles,
        locations: profile.locations.length ? profile.locations : ['Remote'],
        limit,
        experienceLevel: profile.experienceLevel || undefined,
        userId,
        isScheduled: true,
      },
      {
        jobId,
        repeat: { pattern: profile.scheduleCron || '0 8 * * *' },
      }
    );
  } catch (err: any) {
    console.warn(`⚠️ [Scheduler] Failed to sync schedule for user ${userId}: ${err.message}`);
  }
}

export async function bootstrapScheduledSearches(): Promise<void> {
  try {
    const profiles = await searchProfileRepo.findAllScheduled();
    for (const profile of profiles) {
      await syncUserSearchSchedule(profile.userId, profile);
    }
    console.log(`⏰ [Scheduler] Synced ${profiles.length} scheduled search profile(s).`);
  } catch (err: any) {
    console.warn(`⚠️ [Scheduler] Could not bootstrap scheduled searches: ${err.message}`);
  }
}

export async function sendWebhookAlert(webhookUrl: string, text: string): Promise<void> {
  try {
    // Supports both Slack (text) and Discord (content) payloads
    await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, content: text }),
    });
  } catch (err: any) {
    console.warn(`⚠️ [Webhook] Failed to send webhook alert: ${err.message}`);
  }
}
