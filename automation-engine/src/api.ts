import http from 'http';
import { createApiApp } from './api/server.js';
import { prisma, env } from './config/index.js';
import { redisConnection } from './queue/connection.js';

async function bootstrapApi() {
  console.log('🔐 Starting AI Job Agent - API Server...');
  const apiApp = createApiApp();
  const server = http.createServer(apiApp);

  server.listen(env.PORT, () => {
    console.log(`🚀 [API] Listening on port ${env.PORT}`);
  });

  const handleShutdown = async (signal: string) => {
    console.log(`\n🛑 [API] Received ${signal}. Shutting down...`);
    await prisma.$disconnect();
    await redisConnection.quit();
    server.close(() => process.exit(0));
  };

  process.on('SIGINT', () => handleShutdown('SIGINT'));
  process.on('SIGTERM', () => handleShutdown('SIGTERM'));
}

bootstrapApi().catch((error) => {
  console.error('💥 Fatal error during API boot:', error);
  process.exit(1);
});
