import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { createServer as createViteServer } from 'vite';
import { authRouter } from './src/server/routes/auth.ts';
import { projectsRouter } from './src/server/routes/projects.ts';
import { marketplaceRouter } from './src/server/routes/marketplace.ts';
import { setupWebSocketServer } from './src/server/ws.ts';

async function startServer() {
  const app = express();
  const server = http.createServer(app);
  const port = Number(process.env['PORT'] ?? 3000);
  const isProd = process.env['NODE_ENV'] === 'production';

  app.set('trust proxy', true);
  app.use(express.json({ limit: '12mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.use('/api', authRouter);
  app.use('/api', projectsRouter);
  app.use('/api', marketplaceRouter);

  // Attach authenticated WebSocket hub for real-time chat & notifications
  setupWebSocketServer(server);

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  server.listen(port, '0.0.0.0', () => {
    console.log(`BriefReady server listening on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
