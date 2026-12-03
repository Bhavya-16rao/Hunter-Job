import { createApiApp } from './api/server.js';
import { ScrapeWorker } from './workers/scrapeWorker.js';
import { AIWorker } from './workers/aiWorker.js';
import { ResumeWorker } from './workers/resumeWorker.js';
import { ApplyWorker } from './workers/applyWorker.js';
import { NotificationWorker } from './workers/notificationWorker.js';
import { bootstrapScheduledSearches } from './queue/scheduler.js';
import { prisma, env } from './config/index.js';
import { redisConnection } from './queue/connection.js';
import http from 'http';

async function bootstrap() {
  console.log('🤖 Starting AI Job Agent - Automation Engine...');

  // 1. Start the unified HTTP server (API + /health + /metrics) on env.PORT
  const apiApp = createApiApp();
  const port = env.PORT;
  const server = http.createServer(apiApp);
  server.listen(port, () => {
    console.log(`🔐 [Server] API & healthcheck running on port ${port}`);
    console.log(`   Health:         GET  http://localhost:${port}/health`);
    console.log(`   Metrics:        GET  http://localhost:${port}/metrics`);
    console.log(`   Auth:           POST http://localhost:${port}/api/auth/signup`);
    console.log(`   Usage:          GET  http://localhost:${port}/api/me/usage`);
    console.log(`   Applications:   GET  http://localhost:${port}/api/me/applications`);
    console.log(`   Resumes:        POST http://localhost:${port}/api/me/resumes`);
    console.log(`   Search Profile: GET  http://localhost:${port}/api/me/search-profile`);
    console.log(`   Start Search:   POST http://localhost:${port}/api/me/search/start`);
  });

  // 2. Spin up queue workers to start listening for BullMQ dispatches
  console.log('🚀 Bootstrapping BullMQ Workers...');
  const scrapeWorker = new ScrapeWorker();
  const aiWorker = new AIWorker();
  const resumeWorker = new ResumeWorker();
  const applyWorker = new ApplyWorker();
  const notificationWorker = new NotificationWorker();
  await bootstrapScheduledSearches();
  console.log('✅ All BullMQ background workers are active and listening.');

  // 3. Graceful shutdown handler
  const handleShutdown = async (signal: string) => {
    console.log(`\n🛑 Received ${signal}. Initiating graceful shutdown...`);

    // Terminate worker processes
    await scrapeWorker.close();
    await aiWorker.close();
    await resumeWorker.close();
    await applyWorker.close();
    await notificationWorker.close();
    console.log('🔒 Closed all BullMQ workers.');

    // Disconnect connection pools
    await prisma.$disconnect();
    await redisConnection.quit();
    console.log('🔒 Disconnected DB client and Redis connections.');

    // Close HTTP listening port
    server.close(() => {
      console.log('🔒 Closed HTTP server.');
      process.exit(0);
    });
  };

  process.on('SIGINT', () => handleShutdown('SIGINT'));
  process.on('SIGTERM', () => handleShutdown('SIGTERM'));
}

bootstrap().catch((error) => {
  console.error('💥 Fatal error during application boot:', error);
  process.exit(1);
});
export default bootstrap;
