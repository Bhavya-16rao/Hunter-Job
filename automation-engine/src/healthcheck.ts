import http from 'http';
import type { Express, Request, Response } from 'express';
import { env, prisma } from './config/index.js';
import { redisConnection } from './queue/connection.js';
import { register } from './monitoring/metrics.js';

function sendJson(res: http.ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

async function evaluateHealth() {
  let isDbConnected = false;
  let isRedisConnected = false;

  try {
    await prisma.$queryRaw`SELECT 1`;
    isDbConnected = true;
  } catch (dbError) {
    console.error('❌ [Healthcheck] Database check failure:', dbError);
  }

  try {
    await redisConnection.ping();
    isRedisConnected = true;
  } catch (redisError) {
    console.error('❌ [Healthcheck] Redis check failure:', redisError);
  }

  const isHealthy = isDbConnected && isRedisConnected;
  return {
    status: isHealthy ? 200 : 500,
    body: {
      status: isHealthy ? 'healthy' : 'unhealthy',
      database: isDbConnected ? 'connected' : 'disconnected',
      redis: isRedisConnected ? 'connected' : 'disconnected',
    },
  };
}

/**
 * Registers /health, /metrics, and / on an Express app so everything can be
 * served from a single PORT (required on platforms like Render).
 */
export function registerHealthRoutes(app: Express) {
  app.get('/health', async (_req: Request, res: Response) => {
    const { status, body } = await evaluateHealth();
    res.status(status).json(body);
  });

  app.get('/metrics', async (_req: Request, res: Response) => {
    res.setHeader('Content-Type', register.contentType);
    res.end(await register.metrics());
  });

  app.get('/', (_req: Request, res: Response) => {
    res.status(200).json({ service: 'ai-job-agent-automation-engine', status: 'running' });
  });
}

/**
 * Legacy standalone healthcheck and metrics-only HTTP server.
 */
export function startHealthCheckServer() {
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', 'http://localhost');
    const pathname = url.pathname;

    if (pathname === '/health') {
      const { status, body } = await evaluateHealth();
      sendJson(res, status, body);
      return;
    }

    if (pathname === '/metrics') {
      res.writeHead(200, { 'Content-Type': register.contentType });
      res.end(await register.metrics());
      return;
    }

    if (pathname === '/' || pathname === '/dashboard') {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(`
        <!DOCTYPE html>
        <html>
        <head>
          <title>AI Job Agent — Healthcheck</title>
        </head>
        <body>
          <h2>AI Job Agent — Healthcheck Server</h2>
        </body>
        </html>
      `);
      return;
    }

    res.writeHead(404);
    res.end();
  });

  const port = env.PORT || 3000;
  server.listen(port, () => {
    console.log(`🏥 [Healthcheck] Server successfully booted on port ${port}`);
  });

  return server;
}

export default startHealthCheckServer;