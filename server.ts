import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-XSS-Protection', '0');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});

// Lightweight non-sensitive health check endpoint
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', backend: 'firebase' });
});

// All legacy SQLite/Express API routes (including /api/admin/initial-setup) are disabled.
// Legacy database files remain preserved read-only under data/ pending executive review.
app.all('/api/*', (_req, res) => {
  res.status(410).json({
    error: 'This legacy API endpoint has been disabled. The application uses Firebase Authentication and Cloud Firestore.',
  });
});

async function startServer() {
  const isProd = process.env['NODE_ENV'] === 'production';
  const port = Number(process.env['PORT'] ?? 3000);

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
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

  app.listen(port, '0.0.0.0', () => {
    console.log(`Speak Freely web server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
