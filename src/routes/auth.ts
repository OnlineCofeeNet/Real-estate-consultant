import { Router, type Request, type Response } from 'express';
import { randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import axios from 'axios';
import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';
import {
  authenticateUser,
  requireRole,
  createToken,
  hashPassword,
  verifyPassword,
  hasPermission,
  ensureCoreUsersInDb,
  getAllUsersSafe,
  findUserByUsername,
  findUserById,
  findUsersByEmailOrPhone,
  setAuthCookies,
  clearAuthCookies,
  issueCsrfToken,
  setCsrfCookie,
  CSRF_COOKIE_NAME,
  verifyCsrfToken,
  ROLE_PERMISSIONS,
  ROLE_LABELS_FA,
  MAX_FAILED_LOGIN_ATTEMPTS,
  ACCOUNT_LOCK_DURATION_MS,
  type ServerUserRecord,
  type UserRole,
  type PermissionKey,
  type AuthenticatedRequest,
} from '../server/rbac.ts';
import { encryptSensitive, createBlindIndex, getAuthSecret } from '../server/crypto.ts';
import { getCleanEnv } from '../server/env.ts';
import {
  getServerSettings,
  getPublicAuthSettings,
  verifyPatternCode,
  saveServerSettings,
} from '../server/settingsStore.ts';
import { addServerAuditLog } from '../server/audit.ts';

const router = Router();
const USERNAME_RE = /^[a-z0-9._-]{3,40}$/;
const PASSWORD_RE = /[A-Za-z]/;
const DIGIT_RE = /\d/;

function normalizeUsername(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function validPassword(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 8 && PASSWORD_RE.test(value) && DIGIT_RE.test(value);
}

function validUsername(value: unknown): value is string {
  return typeof value === 'string' && USERNAME_RE.test(value.trim().toLowerCase());
}

function safeError(error: unknown) {
  console.error('[Auth Error]:', error);
  return { success: false, error: 'خطای داخلی در سیستم احراز هویت رخ داد.' };
}

function checkLockoutResponse(user: ServerUserRecord, res: Response): boolean {
  const now = Date.now();
  if (user.lockedUntil && user.lockedUntil > now) {
    const remainingMinutes = Math.max(1, Math.ceil((user.lockedUntil - now) / 60000));
    res.status(423).json({
      success: false,
      code: 'ACCOUNT_LOCKED',
      error: `به دلیل تلاش‌های ناموفق متوالی، حساب کاربری به مدت ${remainingMinutes} دقیقه قفل شده است.`,
      lockedUntil: user.lockedUntil,
    });
    return true;
  }
  return false;
}

async function recordFailedAttempt(user: ServerUserRecord): Promise<{ locked: boolean; lockedUntil: number | null }> {
  const now = Date.now();
  const baseCount = user.lockedUntil && user.lockedUntil <= now ? 0 : Number(user.failedLoginAttempts || 0);
  const nextCount = baseCount + 1;
  const shouldLock = nextCount >= MAX_FAILED_LOGIN_ATTEMPTS;
  const lockedUntil = shouldLock ? now + ACCOUNT_LOCK_DURATION_MS : null;

  await db
    .update(users)
    .set({
      failedLoginAttempts: nextCount,
      lockedUntil,
    })
    .where(eq(users.id, user.id));

  if (shouldLock) {
    await addServerAuditLog(
      'account_locked',
      'auth',
      `حساب کاربری ${user.username} پس از ${nextCount} تلاش ناموفق قفل شد.`,
      user.username
    );
  }
  return { locked: shouldLock, lockedUntil };
}

async function resetFailedAttempts(userId: number): Promise<void> {
  await db
    .update(users)
    .set({
      failedLoginAttempts: 0,
      lockedUntil: null,
      lastLoginAt: Date.now(),
    })
    .where(eq(users.id, userId));
}

router.get('/csrf', (req: Request, res: Response) => {
  const existing = req.cookies?.[CSRF_COOKIE_NAME];
  const token = verifyCsrfToken(existing) ? existing : setCsrfCookie(res, issueCsrfToken());
  return res.json({ success: true, csrfToken: token });
});

router.get('/users-count', async (_req: Request, res: Response) => {
  try {
    await ensureCoreUsersInDb();
    const rows = await db.select({ count: sql<number>`count(*)::int` }).from(users);
    const count = Number(rows[0]?.count || 0);
    return res.json({ count, hasUsers: count > 0 });
  } catch (error) {
    console.error('[users-count error]:', error);
    return res.json({ count: 0, hasUsers: false });
  }
});

router.post('/login', async (req: Request, res: Response) => {
  const username = normalizeUsername(req.body?.username);
  const password = req.body?.password;

  if (!username || !password || typeof password !== 'string') {
    return res.status(400).json({ success: false, error: 'نام کاربری و رمز عبور الزامی است.' });
  }

  try {
    const user = await findUserByUsername(username);
    if (!user) {
      return res.status(401).json({ success: false, error: 'نام کاربری یا رمز عبور اشتباه است.' });
    }

    if (checkLockoutResponse(user, res)) return;

    if (!user.passwordHash || !user.salt) {
      return res.status(401).json({
        success: false,
        code: 'PASSWORD_SETUP_REQUIRED',
        error: 'برای این حساب هنوز رمز عبور اولیه تعیین نشده است.',
      });
    }

    const isValid = verifyPassword(password, user.salt, user.passwordHash);
    if (!isValid) {
      const { locked, lockedUntil } = await recordFailedAttempt(user);
      await addServerAuditLog('login_failed', 'auth', `تلاش ناموفق ورود برای ${user.username}`, user.username);
      if (locked) {
        return res.status(423).json({
          success: false,
          code: 'ACCOUNT_LOCKED',
          error: 'حساب به مدت ۱۵ دقیقه قفل شد.',
          lockedUntil,
        });
      }
      return res.status(401).json({ success: false, error: 'نام کاربری یا رمز عبور اشتباه است.' });
    }

    const role = (user.role || 'pending') as UserRole;
    if (role === 'pending') {
      return res.status(403).json({ success: false, code: 'ACCOUNT_PENDING', error: 'حساب در انتظار تایید است.' });
    }

    await resetFailedAttempts(user.id);
    await addServerAuditLog('login', 'auth', `ورود موفق: ${user.username}`, user.username);

    const token = createToken({ userId: user.id, username: user.username, role });
    const csrfToken = setAuthCookies(res, token);

    return res.json({
      success: true,
      csrfToken,
      user: {
        id: user.id,
        username: user.username,
        displayName: user.displayName || user.username,
        role,
        roleLabel: ROLE_LABELS_FA[role] || role,
      },
      permissions: ROLE_PERMISSIONS[role] || [],
    });
  } catch (error) {
    return res.status(500).json(safeError(error));
  }
});

router.get('/available-users', async (req: Request, res: Response) => {
  try {
    const settings = await getServerSettings();
    const publicCfg = getPublicAuthSettings(settings || {});
    const list = await getAllUsersSafe();
    const selectable = list.filter((u) => u.role !== 'pending').map((u) => ({
      id: u.id,
      username: u.username,
      displayName: u.displayName || u.username,
      role: u.role,
      roleLabel: ROLE_LABELS_FA[u.role as UserRole] || u.role,
      needsPasswordSetup: u.needsPasswordSetup,
    }));

    const existingCsrf = req.cookies?.[CSRF_COOKIE_NAME];
    const csrfToken = verifyCsrfToken(existingCsrf) ? existingCsrf : setCsrfCookie(res, issueCsrfToken());

    return res.json({ success: true, authEnabled: publicCfg.authEnabled, csrfToken, users: selectable });
  } catch (error) {
    return res.status(500).json(safeError(error));
  }
});

router.post('/claim-password', async (req: Request, res: Response) => {
  const setupTokenEnv = getCleanEnv('SETUP_BOOTSTRAP_TOKEN') || getCleanEnv('CLAIM_PASSWORD_TOKEN');
  const incomingToken = String(req.headers['x-setup-token'] || req.body?.setupToken || '');

  if (setupTokenEnv) {
    const a = Buffer.from(setupTokenEnv, 'utf8');
    const b = Buffer.from(incomingToken, 'utf8');
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      return res.status(403).json({ success: false, error: 'توکن راه‌اندازی (Setup Token) نامعتبر است.' });
    }
  } else if (process.env.NODE_ENV === 'production') {
    return res.status(403).json({ success: false, error: 'مسیر claim-password در محیط تولید غیرفعال است.' });
  }

  const username = normalizeUsername(req.body?.username);
  const password = req.body?.password;
  if (!username || !validPassword(password)) {
    return res.status(400).json({ success: false, error: 'نام کاربری معتبر و رمز عبور حداقل ۸ کاراکتر الزامی است.' });
  }

  try {
    const user = await findUserByUsername(username);
    if (!user) return res.status(404).json({ success: false, error: 'کاربر یافت نشد.' });
    if (user.passwordHash && user.salt) return res.status(409).json({ success: false, error: 'رمز عبور قبلاً تنظیم شده است.' });

    const salt = randomBytes(16).toString('base64');
    const passwordHash = hashPassword(password, salt);
    await db.update(users).set({ salt, passwordHash, failedLoginAttempts: 0, lockedUntil: null }).where(eq(users.id, user.id));

    await addServerAuditLog('claim_password', 'auth', `تنظیم رمز اولیه برای ${user.username}`, user.username);
    const role = (user.role || 'user') as UserRole;
    const token = createToken({ userId: user.id, username: user.username, role });
    const csrfToken = setAuthCookies(res, token);

    return res.json({ success: true, csrfToken, user: { id: user.id, username: user.username, role } });
  } catch (error) {
    return res.status(500).json(safeError(error));
  }
});

router.post('/login-biometric', async (_req: Request, res: Response) => {
  return res.status(410).json({
    success: false,
    code: 'BIOMETRIC_LOGIN_DEPRECATED',
    error: 'ورود بیومتریک غیرفعال است (410 Gone). لطفاً از نام کاربری و رمز عبور استفاده کنید.',
  });
});

router.post('/logout', (req: AuthenticatedRequest, res: Response) => {
  if (req.user?.username) void addServerAuditLog('logout', 'auth', `خروج: ${req.user.username}`, req.user.username);
  clearAuthCookies(res);
  return res.json({ success: true });
});

router.get('/me', authenticateUser, (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) return res.status(401).json({ success: false, authenticated: false });
  const existingCsrf = req.cookies?.[CSRF_COOKIE_NAME];
  const csrfToken = verifyCsrfToken(existingCsrf) ? existingCsrf : setCsrfCookie(res, issueCsrfToken());

  return res.json({
    success: true,
    authenticated: true,
    csrfToken,
    user: req.user,
    permissions: ROLE_PERMISSIONS[req.user.role] || [],
  });
});

export default router;
