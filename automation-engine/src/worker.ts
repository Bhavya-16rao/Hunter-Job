import { ScrapeWorker } from './workers/scrapeWorker.js';
import { AIWorker } from './workers/aiWorker.js';
import { ResumeWorker } from './workers/resumeWorker.js';
import { ApplyWorker } from './workers/applyWorker.js';
import { NotificationWorker } from './workers/notificationWorker.js';
import { bootstrapScheduledSearches } from './queue/scheduler.js';
import { prisma } from './config/index.js';
import { redisConnection } from './queue/connection.js';

async function bootstrapWorker() {
  console.log('⚙️ Starting AI Job Agent - Background Workers...');

  const scrapeWorker = new ScrapeWorker();
  const aiWorker = new AIWorker();
  const resumeWorker = new ResumeWorker();
  const applyWorker = new ApplyWorker();
  const notificationWorker = new NotificationWorker();

  await bootstrapScheduledSearches();
  console.log('✅ All BullMQ background workers and scheduler are active.');

  const handleShutdown = async (signal: string) => {
    console.log(`\n🛑 [Worker] Received ${signal}. Shutting down...`);
    await scrapeWorker.close();
    await aiWorker.close();
    await resumeWorker.close();
    await applyWorker.close();
    await notificationWorker.close();
    await prisma.$disconnect();
    await redisConnection.quit();
    process.exit(0);
  };

  process.on('SIGINT', () => handleShutdown('SIGINT'));
  process.on('SIGTERM', () => handleShutdown('SIGTERM'));
}

bootstrapWorker().catch((error) => {
  console.error('💥 Fatal error during Worker boot:', error);
  process.exit(1);
});
