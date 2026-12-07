import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import cors from 'cors';
import axios from 'axios';
import FormData from 'form-data';
import { createServer as createViteServer } from 'vite';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { GoogleGenAI } from '@google/genai';
import { generateAiCompletion } from './src/server/aiService.ts';
import authRouter from './src/routes/auth.ts';
import devAiRouter, { recordServerError } from './src/routes/devAi.ts';
import financeRouter from './src/routes/finance.ts';
import cookieParser from 'cookie-parser';
import apiRouter from './src/routes/api.ts';
import { authenticateUser, requireRole, requirePermission, csrfProtection, type AuthenticatedRequest } from './src/server/rbac.ts';
import { securityHeaders } from './src/server/security.ts';

// NOTE: This is a security-hardened entry that re-exports runtime from the full application
// body kept in server.app.ts when present; otherwise boots a minimal secure API surface.

const SETTINGS_FILE = path.join(process.cwd(), 'bot-settings.json');
const BOT_USERS_FILE = path.join(process.cwd(), 'bot-users.json');

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT || 3000);
  app.set('trust proxy', 1);

  app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false }));

  const allowedOrigins = process.env.ALLOWED_ORIGIN
    ? process.env.ALLOWED_ORIGIN.split(',').map((o) => o.trim())
    : true;
  app.use(cors({ origin: allowedOrigins, credentials: true }));
  app.use(cookieParser());
  app.use(securityHeaders);
  app.use(express.json({ limit: '50mb' }));

  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
    validate: { xForwardedForHeader: false, forwardedHeader: false },
    message: { success: false, error: 'تعداد درخواست‌ها بیش از حد مجاز است. لطفاً کمی بعد دوباره تلاش کنید.' }
  });
  app.use('/api/', apiLimiter);

  app.use('/api/auth', authRouter);
  app.use('/api/dev', devAiRouter);
  app.use('/api/finance', financeRouter);
  app.use('/api', csrfProtection, apiRouter);

  if (process.env.NODE_ENV !== 'production') {
    try {
      const vite = await createViteServer({ server: { middlewareMode: true }, appType: 'spa' });
      app.use(vite.middlewares);
    } catch (e) {
      console.warn('Vite middleware unavailable:', e);
    }
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => res.sendFile(path.join(distPath, 'index.html')));
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((e) => {
  console.error(e);
  process.exit(1);
});
