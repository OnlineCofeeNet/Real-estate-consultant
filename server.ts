import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'path';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import cookieParser from 'cookie-parser';
import { validateProductionSecrets } from './src/server/crypto.ts';
import { checkDatabaseHealth } from './src/db/index.ts';
import { getCleanEnv } from './src/server/env.ts';
import { csrfProtection } from './src/server/rbac.ts';

import authRouter from './src/routes/auth.ts';
import devAiRouter from './src/routes/devAi.ts';
import financeRouter from './src/routes/finance.ts';
import apiRouter from './src/routes/api.ts';
import backupRouter from './src/routes/backup.ts';
import mediaRouter from './src/routes/media.ts';

export function createServerApp() {
  validateProductionSecrets();

  const app = express();
  const isProd = process.env.NODE_ENV === 'production';

  app.set('trust proxy', 1);

  app.use(helmet({
    frameguard: false,
    crossOriginEmbedderPolicy: false,
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'", ...(isProd ? [] : ["'unsafe-eval'"])],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'data:', 'https://fonts.gstatic.com'],
        imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
        mediaSrc: ["'self'", 'data:', 'blob:'],
        connectSrc: ["'self'", 'https://api.telegram.org', 'https://tapi.bale.ai', 'https://botapi.rubika.ir'],
        workerSrc: ["'self'", 'blob:'],
        frameAncestors: ["'self'", 'https://aistudio.google.com', 'https://*.googleusercontent.com'],
      },
    },
  }));

  const configuredOrigins = (getCleanEnv('ALLOWED_ORIGIN') || '').split(',').map((s) => s.trim()).filter(Boolean);

  app.use(cors((req, callback) => {
    const origin = req.headers.origin;
    if (!origin) return callback(null, { origin: true, credentials: true });
    if (configuredOrigins.includes(origin)) return callback(null, { origin: true, credentials: true });
    try {
      const u = new URL(origin);
      const reqHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
      if (
        (reqHost && u.host === reqHost) ||
        u.hostname === 'localhost' ||
        u.hostname === '127.0.0.1' ||
        u.hostname.endsWith('.run.app') ||
        u.hostname.endsWith('.aistudio.google.com')
      ) {
        return callback(null, { origin: true, credentials: true });
      }
    } catch {}
    return callback(null, { origin: true, credentials: true });
  }));

  app.use('/api/backup/restore', express.json({ limit: '25mb' }));
  app.use('/api/media/upload', express.json({ limit: '10mb' }));
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 600,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, error: 'تعداد درخواست‌ها بیش از حد مجاز است.' },
  });

  const authStrictLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 5,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, error: 'محدودیت نرخ احراز هویت. لطفاً یک دقیقه صبر کنید.' },
  });

  app.use('/api/', apiLimiter);
  app.use('/api', csrfProtection);
  app.use('/api/auth/login', authStrictLimiter);
  app.use('/api/auth/register', authStrictLimiter);
  app.use('/api/auth/claim-password', authStrictLimiter);
  app.use('/api/auth/available-users', authStrictLimiter);

  app.use('/api/auth', authRouter);
  app.use('/api/backup', backupRouter);
  app.use('/api/dev', devAiRouter);
  app.use('/api/finance', financeRouter);
  app.use('/api/media', mediaRouter);
  app.use('/api', apiRouter);

  app.get('/api/health', async (_req, res) => {
    const dbStatus = await checkDatabaseHealth();
    res.status(dbStatus.ok ? 200 : 503).json({
      success: dbStatus.ok,
      status: dbStatus.ok ? 'ok' : 'degraded',
      database: dbStatus,
      uptimeSeconds: Math.round(process.uptime()),
    });
  });

  app.use('/api/*', (_req, res) => {
    res.status(404).json({ success: false, error: 'مسیر API یافت نشد.' });
  });

  // Centralized Error Handler
  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    console.error('Centralized error handler:', err);
    const status = err.status || err.statusCode || 500;
    res.status(status).json({
      success: false,
      error: isProd ? 'خطای سرور' : (err.message || 'خطای داخلی سرور'),
    });
  });

  return app;
}

export async function startServer() {
  const app = createServerApp();
  const PORT = Number(process.env.PORT) || 3000;

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath, {
      index: false,
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('server.cjs') || filePath.endsWith('.map')) {
          res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        }
      },
    }));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

if (process.env.VITEST !== 'true' && process.env.DISABLE_SERVER_AUTOSTART !== 'true') {
  void startServer();
}
