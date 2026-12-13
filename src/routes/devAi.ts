import { Router, type Response } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { authenticateUser, requireRole, type AuthenticatedRequest } from '../server/rbac.ts';
import { addServerAuditLog } from '../server/audit.ts';

const router = Router();

router.use((req: AuthenticatedRequest, res: Response, next) => {
  const isDev = process.env.NODE_ENV === 'development';
  const consoleEnabled = process.env.ENABLE_DEV_CONSOLE === 'true';

  if (!isDev || !consoleEnabled) {
    return res.status(404).json({ success: false, error: 'کنسول توسعه در این محیط غیرفعال است.' });
  }
  next();
});

router.get('/ai-keys/status', authenticateUser, requireRole('developer'), (_req, res) => {
  return res.json({ success: true, keys: { deepseek: { configured: true } } });
});

router.post('/save-file', authenticateUser, requireRole('developer'), async (req: AuthenticatedRequest, res: Response) => {
  const { filePath, content } = req.body;
  if (!filePath || typeof filePath !== 'string') {
    return res.status(400).json({ success: false, error: 'مسیر فایل نامعتبر است.' });
  }

  const resolved = path.resolve(process.cwd(), filePath);
  const root = process.cwd();

  if (!resolved.startsWith(root) || resolved.includes('.git') || resolved.includes('node_modules')) {
    await addServerAuditLog('dev_console_violation', 'dev_console', `تلاش غیرمجاز دسترسی به مسیر: ${filePath}`, req.user?.username);
    return res.status(403).json({ success: false, error: 'دسترسی غیرمجاز به مسیر خارج از workspace یا مسدود شده.' });
  }

  try {
    fs.writeFileSync(resolved, content || '', 'utf8');
    await addServerAuditLog('dev_console_save', 'dev_console', `ذخیره فایل: ${filePath}`, req.user?.username);
    return res.json({ success: true, message: 'فایل با موفقیت ذخیره شد.' });
  } catch (err: any) {
    await addServerAuditLog('dev_console_error', 'dev_console', `خطا در ذخیره فایل ${filePath}: ${err.message}`, req.user?.username);
    return res.status(500).json({ success: false, error: 'خطا در ذخیره فایل.' });
  }
});

export default router;
