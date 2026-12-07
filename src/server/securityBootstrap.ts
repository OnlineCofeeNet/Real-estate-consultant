/**
 * Security middleware bootstrap — cookie parsing, headers, CSRF.
 * Imported early from server.ts so auth cookies and double-submit CSRF work.
 */
import type { Express } from 'express';
import cookieParser from 'cookie-parser';
import { csrfProtection } from './rbac.ts';
import { securityHeaders } from './security.ts';
import apiRouter from '../routes/api.ts';

export function applySecurityMiddleware(app: Express) {
  app.use(cookieParser());
  app.use(securityHeaders);
}

export function mountProtectedApi(app: Express) {
  app.use('/api', csrfProtection, apiRouter);
}
