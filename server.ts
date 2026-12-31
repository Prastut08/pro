import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { authRouter } from './src/server/routes/auth.ts';
import { projectsRouter } from './src/server/routes/projects.ts';
import { marketplaceRouter } from './src/server/routes/marketplace.ts';
import { setupWebSocketServer } from './src/server/ws.ts';
import { isPostgresConfigured } from './src/server/local-store.ts';
import { verifyDatabaseConnection } from './src/db/index.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function startServer() {
  const app = express();
  const server = http.createServer(app);
  const port = Number(process.env['PORT'] ?? 3000);
  const isProd = process.env['NODE_ENV'] === 'production';

  app.set('trust proxy', true);
  app.use(express.json({ limit: '12mb' }));

  // Lightweight liveness: process is up and able to serve HTTP.
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      uptime: Math.round(process.uptime()),
      postgres: isPostgresConfigured(),
      environment: isProd ? 'production' : 'development',
    });
  });

  // Readiness that verifies the database is reachable when PostgreSQL is configured.
  app.get('/api/health/db', async (_req, res) => {
    if (!isPostgresConfigured()) {
      res.status(503).json({ ok: false, postgres: false });
      return;
    }
    try {
      const { sql } = await import('drizzle-orm');
      const { db } = await import('./src/db/index.ts');
      await db.execute(sql`SELECT 1`);
      res.json({ ok: true, postgres: true });
    } catch (error) {
      console.error('Database readiness check failed:', error instanceof Error ? error.message : error);
      res.status(503).json({ ok: false, postgres: false });
    }
  });

  app.use('/api', authRouter);
  app.use('/api', projectsRouter);
  app.use('/api', marketplaceRouter);

  // Attach authenticated WebSocket hub for real-time chat & notifications.
  // Shares the exact HTTP server Express uses so `/ws` and `/api` share one origin.
  setupWebSocketServer(server);

  if (isProd) {
    // Never boot the Vite dev server in production. `npm start` must serve the
    // Vite-built `dist` that `npm run build` produces.
    const distDir = path.resolve(__dirname, 'dist');
    if (!fs.existsSync(path.join(distDir, 'index.html'))) {
      console.error(
        'Production build not found at dist/index.html. Run `npm run build` before starting, or set NODE_ENV correctly.',
      );
      process.exit(1);
    }
    app.use(express.static(distDir, { extensions: ['html'] }));
    // SPA fallback: only serve index.html for non-API, non-file routes.
    app.get(/^\/(?!api\/).*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const allowLocalFallbackInProd = process.env['ALLOW_LOCAL_STORE_IN_PRODUCTION'] === 'true';
  let postgresConnected = false;

  if (isPostgresConfigured()) {
    try {
      postgresConnected = await verifyDatabaseConnection();
    } catch (error) {
      console.error(
        'PostgreSQL connectivity check failed:',
        error instanceof Error ? error.message : error,
      );
      if (isProd) {
        console.error('FATAL: PostgreSQL is required in production. Refusing to start.');
        process.exit(1);
      }
    }
  } else if (isProd && !allowLocalFallbackInProd) {
    console.error(
      'FATAL: No PostgreSQL connection configured (DATABASE_URL or SQL_*). Refusing to fall back to local JSON storage in production.',
    );
    process.exit(1);
  }

  server.listen(port, '0.0.0.0', () => {
    console.log(
      `BriefReady server listening on 0.0.0.0:${port} (${isProd ? 'production' : 'development'}, postgres=${postgresConnected})`,
    );
  });

  const shutdown = (signal: string) => {
    console.log(`Received ${signal}, shutting down...`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 10_000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});