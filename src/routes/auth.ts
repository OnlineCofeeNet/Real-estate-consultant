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
import { encryptSensitive, createBlindIndex } from '../server/crypto.ts';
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

function constantTimeEquals(aStr: string, bStr: string): boolean {
  const a = Buffer.from(aStr, 'utf8');
  const b = Buffer.from(bStr, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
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

// 0. Issue/Refresh CSRF token cookie and return value for SPA headers
router.get('/csrf', (req: Request, res: Response) => {
  const existing = req.cookies?.[CSRF_COOKIE_NAME];
  const token = verifyCsrfToken(existing) ? existing : setCsrfCookie(res, issueCsrfToken());
  return res.json({ success: true, csrfToken: token });
});

// 1. Check if first run / account count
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

// 2. Create Initial Administrator Account (One-Time Setup)
router.post('/first-admin', async (req: Request, res: Response) => {
  const username = normalizeUsername(req.body?.username);
  const password = req.body?.password;

  if (!validUsername(username)) {
    return res.status(400).json({ success: false, error: 'نام کاربری باید ۳ الی ۴۰ کاراکتر لاتین و عدد باشد.' });
  }
  if (!validPassword(password)) {
    return res.status(400).json({ success: false, error: 'رمز عبور باید حداقل ۸ کاراکتر و دارای حداقل یک حرف و یک عدد باشد.' });
  }

  try {
    const existingRows = await db.select({ id: users.id }).from(users);
    if (existingRows.length > 0) {
      return res.status(400).json({ success: false, error: 'حساب مدیر اولیه قبلاً ایجاد شده است.' });
    }

    const salt = randomBytes(16).toString('base64');
    const passwordHash = hashPassword(password, salt);
    const now = Date.now();
    const emailRaw = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : null;
    const phoneRaw = typeof req.body?.phone === 'string' ? req.body.phone.trim() : null;

    const inserted = await db
      .insert(users)
      .values({
        username,
        displayName: username,
        passwordHash,
        salt,
        role: 'admin',
        email: encryptSensitive(emailRaw),
        emailHash: createBlindIndex(emailRaw),
        phone: encryptSensitive(phoneRaw),
        phoneHash: createBlindIndex(phoneRaw),
        createdAt: now,
        lastLoginAt: now,
      })
      .returning({ id: users.id, username: users.username, role: users.role });

    const created = inserted[0];
    const token = createToken({ userId: created.id, username, role: 'admin' });
    const csrfToken = setAuthCookies(res, token);

    return res.status(201).json({
      success: true,
      csrfToken,
      user: {
        id: created.id,
        username,
        role: 'admin',
        roleLabel: ROLE_LABELS_FA['admin'],
      },
      permissions: ROLE_PERMISSIONS['admin'],
    });
  } catch (error) {
    return res.status(500).json(safeError(error));
  }
});

// 3. User Login with Server-Side Verification, Account Lockout, and HttpOnly Cookie Issuance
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

    if (checkLockoutResponse(user, res)) {
      return;
    }

    if (!user.passwordHash || !user.salt) {
      return res.status(401).json({
        success: false,
        code: 'PASSWORD_SETUP_REQUIRED',
        error: 'برای این حساب هنوز رمز عبور اولیه تعیین نشده است. لطفاً ابتدا رمز عبور تعیین کنید.',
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
          error: 'به دلیل ۵ تلاش ناموفق متوالی، حساب به مدت ۱۵ دقیقه قفل شد.',
          lockedUntil,
        });
      }
      return res.status(401).json({ success: false, error: 'نام کاربری یا رمز عبور اشتباه است.' });
    }

    const role = user.role || 'pending';
    if (role === 'pending') {
      return res.status(403).json({
        success: false,
        error: 'حساب کاربری شما توسط مدیر ارشد تایید نشده است. لطفاً منتظر بمانید.',
        code: 'ACCOUNT_PENDING',
      });
    }

    await resetFailedAttempts(user.id);
    await addServerAuditLog('login', 'auth', `ورود موفق کاربر: ${user.username}`, user.username);

    const token = createToken({ userId: user.id, username: user.username, role });
    const csrfToken = setAuthCookies(res, token);

    return res.json({
      success: true,
      csrfToken,
      user: {
        id: user.id,
        username: user.username,
        displayName: user.displayName || user.username,
        avatar: user.avatar || '',
        role,
        roleLabel: ROLE_LABELS_FA[role] || role,
        email: user.email,
        phone: user.phone,
      },
      permissions: ROLE_PERMISSIONS[role] || [],
    });
  } catch (error) {
    return res.status(500).json(safeError(error));
  }
});

// 3.1. Get Available Users for Passwordless Selection Mode
router.get('/available-users', async (req: Request, res: Response) => {
  try {
    const settings = await getServerSettings();
    const publicCfg = getPublicAuthSettings(settings || {});
    const authEnabled = publicCfg.authEnabled !== false;

    const list = await getAllUsersSafe();
    const coreOrder = ['development', 'management', 'user'];
    const selectable = list
      .filter((u) => u.role !== 'pending')
      .filter((u) => coreOrder.includes(u.username.toLowerCase()) || u.role === 'developer' || u.role === 'user')
      .sort((a, b) => {
        const ia = coreOrder.indexOf(a.username.toLowerCase());
        const ib = coreOrder.indexOf(b.username.toLowerCase());
        const oa = ia === -1 ? 99 : ia;
        const ob = ib === -1 ? 99 : ib;
        return oa - ob || a.id - b.id;
      })
      .map((u) => ({
        id: u.id,
        username: u.username,
        displayName: u.displayName || (u.username === 'management' ? 'management/admin' : u.username),
        avatar: u.avatar || '',
        role: u.role,
        roleLabel: ROLE_LABELS_FA[u.role] || u.role,
        description: u.description || '',
        needsPasswordSetup: u.needsPasswordSetup,
        permissions: ROLE_PERMISSIONS[u.role] || [],
      }));

    // Ensure CSRF token cookie is initialized for SPA login calls
    const existingCsrf = req.cookies?.[CSRF_COOKIE_NAME];
    const csrfToken = verifyCsrfToken(existingCsrf) ? existingCsrf : setCsrfCookie(res, issueCsrfToken());

    return res.json({
      success: true,
      authEnabled,
      publicSettings: publicCfg,
      csrfToken,
      users: selectable,
    });
  } catch (error) {
    return res.status(500).json(safeError(error));
  }
});

// 3.1.1. Claim / Set Initial Password for an unclaimed core account
router.post('/claim-password', async (req: Request, res: Response) => {
  const username = normalizeUsername(req.body?.username);
  const password = req.body?.password;

  if (!username || !validPassword(password)) {
    return res.status(400).json({
      success: false,
      error: 'نام کاربری معتبر و رمز عبور حداقل ۸ کاراکتر شامل حروف و عدد الزامی است.',
    });
  }

  try {
    const user = await findUserByUsername(username);
    if (!user) {
      return res.status(404).json({ success: false, error: 'حساب کاربری یافت نشد.' });
    }
    if (user.passwordHash && user.salt) {
      return res.status(409).json({ success: false, error: 'برای این حساب قبلاً رمز عبور ثبت شده است.' });
    }

    const salt = randomBytes(16).toString('base64');
    const passwordHash = hashPassword(password, salt);
    await db
      .update(users)
      .set({
        salt,
        passwordHash,
        failedLoginAttempts: 0,
        lockedUntil: null,
        lastLoginAt: Date.now(),
      })
      .where(eq(users.id, user.id));

    await addServerAuditLog('claim_password', 'auth', `تنظیم رمز اولیه حساب: ${user.username}`, user.username);

    const role = user.role || 'user';
    const token = createToken({ userId: user.id, username: user.username, role });
    const csrfToken = setAuthCookies(res, token);

    return res.json({
      success: true,
      csrfToken,
      user: {
        id: user.id,
        username: user.username,
        displayName: user.displayName || user.username,
        avatar: user.avatar || '',
        role,
        roleLabel: ROLE_LABELS_FA[role] || role,
        email: user.email,
        phone: user.phone,
      },
      permissions: ROLE_PERMISSIONS[role] || [],
    });
  } catch (error) {
    return res.status(500).json(safeError(error));
  }
});

// 3.2. Passwordless User Selection Login (Disabled by default; requires explicit opt-in)
router.post('/select-user', async (req: Request, res: Response) => {
  const username = normalizeUsername(req.body?.username);
  if (!username) {
    return res.status(400).json({ success: false, error: 'انتخاب نام کاربری الزامی است.' });
  }

  try {
    const settings = await getServerSettings();
    const passwordlessAllowed =
      (settings?.authEnabled === false && settings?.allowPasswordlessSelection === true) ||
      process.env.ALLOW_PASSWORDLESS_LOGIN === 'true';

    if (!passwordlessAllowed) {
      return res.status(403).json({
        success: false,
        code: 'PASSWORDLESS_DISABLED',
        error: 'ورود بدون رمز عبور غیرفعال است. لطفاً با نام کاربری و رمز عبور وارد شوید.',
      });
    }

    const user = await findUserByUsername(username);
    if (!user) {
      return res.status(404).json({ success: false, error: 'کاربر انتخاب‌شده در سامانه یافت نشد.' });
    }

    const role = user.role || 'pending';
    if (role === 'pending') {
      return res.status(403).json({
        success: false,
        error: 'این حساب کاربری در انتظار تأیید است.',
        code: 'ACCOUNT_PENDING',
      });
    }

    await resetFailedAttempts(user.id);
    await addServerAuditLog('login_select_user', 'auth', `ورود انتخابی کاربر: ${user.username}`, user.username);

    const token = createToken({ userId: user.id, username: user.username, role });
    const csrfToken = setAuthCookies(res, token);

    return res.json({
      success: true,
      csrfToken,
      user: {
        id: user.id,
        username: user.username,
        displayName: user.displayName || user.username,
        avatar: user.avatar || '',
        role,
        roleLabel: ROLE_LABELS_FA[role] || role,
        email: user.email,
        phone: user.phone,
      },
      permissions: ROLE_PERMISSIONS[role] || [],
    });
  } catch (error) {
    return res.status(500).json(safeError(error));
  }
});

// 3.3. Server-verified Pattern Lock Login (hashed scrypt pattern + lockout)
router.post('/login-pattern', async (req: Request, res: Response) => {
  const patternCode = typeof req.body?.patternCode === 'string' ? req.body.patternCode.trim() : '';
  if (!patternCode) {
    return res.status(400).json({ success: false, error: 'الگوی ورود الزامی است.' });
  }

  try {
    const settings = await getServerSettings();
    if (!settings?.patternLockEnabled || !settings?.patternLockCode) {
      return res.status(400).json({ success: false, error: 'ورود با الگو در تنظیمات فعال نیست.' });
    }

    const user = await findUserByUsername('management');
    if (!user) {
      return res.status(404).json({ success: false, error: 'حساب مدیریت یافت نشد.' });
    }
    if (checkLockoutResponse(user, res)) {
      return;
    }

    const storedPattern = String(settings.patternLockCode);
    if (!verifyPatternCode(patternCode, storedPattern)) {
      const { locked, lockedUntil } = await recordFailedAttempt(user);
      await addServerAuditLog('login_pattern_failed', 'auth', 'الگوی رسم‌شده نامعتبر بود.', user.username);
      if (locked) {
        return res.status(423).json({
          success: false,
          code: 'ACCOUNT_LOCKED',
          error: 'به دلیل ۵ تلاش ناموفق، حساب مدیریت به مدت ۱۵ دقیقه قفل شد.',
          lockedUntil,
        });
      }
      return res.status(401).json({ success: false, error: 'الگوی رسم‌شده صحیح نمی‌باشد.' });
    }

    // Transparently upgrade legacy unhashed pattern codes
    if (!storedPattern.startsWith('pattern:v1:')) {
      await saveServerSettings({ patternLockCode: patternCode }, 'developer').catch(() => {});
    }

    await resetFailedAttempts(user.id);
    await addServerAuditLog('login_pattern', 'auth', `ورود با الگوی امنیتی: ${user.username}`, user.username);
    const token = createToken({ userId: user.id, username: user.username, role: user.role });
    const csrfToken = setAuthCookies(res, token);

    return res.json({
      success: true,
      csrfToken,
      user: {
        id: user.id,
        username: user.username,
        displayName: 'management/admin (الگو)',
        avatar: user.avatar || '',
        role: user.role,
        roleLabel: ROLE_LABELS_FA[user.role] || user.role,
      },
      permissions: ROLE_PERMISSIONS[user.role] || [],
    });
  } catch (error) {
    return res.status(500).json(safeError(error));
  }
});

// 3.4. Server-verified Biometric Login (strictly requires registered credentialId)
router.post('/login-biometric', async (req: Request, res: Response) => {
  try {
    const settings = await getServerSettings();
    if (!settings?.biometricLoginEnabled) {
      return res.status(400).json({ success: false, error: 'ورود با اثر انگشت در تنظیمات فعال نیست.' });
    }

    const expectedCred =
      typeof settings.biometricCredentialId === 'string' ? settings.biometricCredentialId.trim() : '';
    const credentialId = typeof req.body?.credentialId === 'string' ? req.body.credentialId.trim() : '';

    if (!expectedCred || !credentialId) {
      return res.status(401).json({
        success: false,
        code: 'BIOMETRIC_NOT_REGISTERED',
        error: 'شناسه بیومتریک معتبر ارسال یا ثبت نشده است.',
      });
    }

    const user = await findUserByUsername('management');
    if (!user) {
      return res.status(404).json({ success: false, error: 'حساب مدیریت یافت نشد.' });
    }
    if (checkLockoutResponse(user, res)) {
      return;
    }

    if (!constantTimeEquals(expectedCred, credentialId)) {
      const { locked, lockedUntil } = await recordFailedAttempt(user);
      await addServerAuditLog('login_biometric_failed', 'auth', 'عدم تطابق شناسه بیومتریک.', user.username);
      if (locked) {
        return res.status(423).json({
          success: false,
          code: 'ACCOUNT_LOCKED',
          error: 'به دلیل ۵ تلاش ناموفق، حساب مدیریت به مدت ۱۵ دقیقه قفل شد.',
          lockedUntil,
        });
      }
      return res.status(401).json({ success: false, error: 'اعتبارسنجی بیومتریک نامعتبر است.' });
    }

    await resetFailedAttempts(user.id);
    await addServerAuditLog('login_biometric', 'auth', `ورود با اثر انگشت: ${user.username}`, user.username);
    const token = createToken({ userId: user.id, username: user.username, role: user.role });
    const csrfToken = setAuthCookies(res, token);

    return res.json({
      success: true,
      csrfToken,
      user: {
        id: user.id,
        username: user.username,
        displayName: 'management/admin (اثر انگشت)',
        avatar: user.avatar || '',
        role: user.role,
        roleLabel: ROLE_LABELS_FA[user.role] || user.role,
      },
      permissions: ROLE_PERMISSIONS[user.role] || [],
    });
  } catch (error) {
    return res.status(500).json(safeError(error));
  }
});

// 3.5 Logout (clears HttpOnly cookie)
router.post('/logout', (req: AuthenticatedRequest, res: Response) => {
  if (req.user?.username) {
    void addServerAuditLog('logout', 'auth', `خروج کاربر: ${req.user.username}`, req.user.username);
  }
  clearAuthCookies(res);
  return res.json({ success: true });
});

// 4. Register Account (New users start as 'pending')
router.post('/register', async (req: Request, res: Response) => {
  const username = normalizeUsername(req.body?.username);
  const password = req.body?.password;

  if (!validUsername(username) || !validPassword(password)) {
    return res.status(400).json({ success: false, error: 'نام کاربری یا رمز عبور مطابق با استانداردهای امنیتی نیست.' });
  }

  try {
    const existing = await findUserByUsername(username);
    if (existing) {
      return res.status(409).json({ success: false, error: 'این نام کاربری قبلاً در سامانه ثبت شده است.' });
    }

    const salt = randomBytes(16).toString('base64');
    const now = Date.now();
    const emailRaw = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : null;
    const phoneRaw = typeof req.body?.phone === 'string' ? req.body.phone.trim() : null;
    const q1 = typeof req.body?.q1 === 'string' ? req.body.q1.trim() : null;
    const a1 = typeof req.body?.a1 === 'string' ? req.body.a1.trim().toLowerCase() : null;
    const q2 = typeof req.body?.q2 === 'string' ? req.body.q2.trim() : null;
    const a2 = typeof req.body?.a2 === 'string' ? req.body.a2.trim().toLowerCase() : null;

    await db.insert(users).values({
      username,
      displayName: username,
      passwordHash: hashPassword(password, salt),
      salt,
      role: 'pending',
      securityQuestion1: encryptSensitive(q1),
      securityAnswer1Hash: a1 ? hashPassword(a1, salt) : null,
      securityQuestion2: encryptSensitive(q2),
      securityAnswer2Hash: a2 ? hashPassword(a2, salt) : null,
      email: encryptSensitive(emailRaw),
      emailHash: createBlindIndex(emailRaw),
      phone: encryptSensitive(phoneRaw),
      phoneHash: createBlindIndex(phoneRaw),
      createdAt: now,
    });

    return res.status(201).json({
      success: true,
      message: 'ثبت‌نام با موفقیت انجام شد. پس از تایید توسط مدیر سیستم می‌توانید وارد شوید.',
    });
  } catch (error) {
    return res.status(500).json(safeError(error));
  }
});

// 5. Verify Current Session and Return Server-Verified Identity
router.get('/me', authenticateUser, (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) {
    return res.status(401).json({ success: false, authenticated: false });
  }

  const existingCsrf = req.cookies?.[CSRF_COOKIE_NAME];
  const csrfToken = verifyCsrfToken(existingCsrf) ? existingCsrf : setCsrfCookie(res, issueCsrfToken());

  return res.json({
    success: true,
    authenticated: true,
    csrfToken,
    user: {
      id: req.user.id,
      username: req.user.username,
      displayName: req.user.displayName || req.user.username,
      avatar: req.user.avatar || '',
      role: req.user.role,
      roleLabel: ROLE_LABELS_FA[req.user.role] || req.user.role,
      email: req.user.email,
      phone: req.user.phone,
    },
    permissions: ROLE_PERMISSIONS[req.user.role] || [],
  });
});

router.get('/me/profile', authenticateUser, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const user = await findUserById(req.user!.id);
    if (!user) {
      return res.status(404).json({ success: false, error: 'حساب کاربری یافت نشد.' });
    }
    return res.json({
      success: true,
      profile: {
        id: user.id,
        username: user.username,
        displayName: user.displayName || user.username,
        avatar: user.avatar || '',
        role: user.role,
        phone: user.phone || '',
        email: user.email || '',
        securityQuestion1: user.securityQuestion1 || '',
        securityQuestion2: user.securityQuestion2 || '',
      },
    });
  } catch (error) {
    return res.status(500).json(safeError(error));
  }
});

const SAFE_AVATAR_DATA_RE = /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;
const SAFE_AVATAR_PRESET_RE = /^preset:[a-z0-9_-]{2,40}$/;

const profileUpdateSchema = z.object({
  displayName: z.string().trim().min(2).max(80).optional(),
  avatar: z.string().trim().max(180_000).optional().or(z.literal('')),
  phone: z.string().trim().min(5).max(32),
  email: z.string().trim().email().max(120).optional().or(z.literal('')),
  securityQuestion1: z.string().trim().min(3).max(200),
  securityAnswer1: z.string().trim().max(200).optional(),
  securityQuestion2: z.string().trim().min(3).max(200),
  securityAnswer2: z.string().trim().max(200).optional(),
});

router.put('/me/profile', authenticateUser, async (req: AuthenticatedRequest, res: Response) => {
  const parsed = profileUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ success: false, error: 'اطلاعات پروفایل نامعتبر است.' });
  }

  try {
    const user = await findUserById(req.user!.id);
    if (!user) {
      return res.status(404).json({ success: false, error: 'حساب کاربری یافت نشد.' });
    }

    const { displayName, avatar, phone, email, securityQuestion1, securityAnswer1, securityQuestion2, securityAnswer2 } = parsed.data;
    const salt = user.salt || randomBytes(16).toString('base64');

    const updateSet: Record<string, any> = {
      phone: encryptSensitive(phone),
      phoneHash: createBlindIndex(phone),
      securityQuestion1: encryptSensitive(securityQuestion1),
      securityQuestion2: encryptSensitive(securityQuestion2),
    };

    if (displayName !== undefined && displayName.trim()) {
      updateSet.displayName = displayName.trim();
    }

    if (avatar !== undefined) {
      if (avatar === '') {
        updateSet.avatar = null;
      } else if (SAFE_AVATAR_PRESET_RE.test(avatar) || SAFE_AVATAR_DATA_RE.test(avatar)) {
        updateSet.avatar = avatar;
      } else {
        return res.status(400).json({ success: false, error: 'فرمت آواتار نامعتبر است.' });
      }
    }

    if (!user.salt) {
      updateSet.salt = salt;
    }
    if (email !== undefined) {
      const cleanEmail = email.trim().toLowerCase() || null;
      updateSet.email = encryptSensitive(cleanEmail);
      updateSet.emailHash = createBlindIndex(cleanEmail);
    }
    if (securityAnswer1 && securityAnswer1.trim()) {
      updateSet.securityAnswer1Hash = hashPassword(securityAnswer1.trim().toLowerCase(), salt);
    }
    if (securityAnswer2 && securityAnswer2.trim()) {
      updateSet.securityAnswer2Hash = hashPassword(securityAnswer2.trim().toLowerCase(), salt);
    }

    await db.update(users).set(updateSet).where(eq(users.id, user.id));
    return res.json({
      success: true,
      message: 'پروفایل و تنظیمات امنیتی با موفقیت به‌روزرسانی شد.',
      profile: {
        displayName: updateSet.displayName ?? user.displayName ?? user.username,
        avatar: updateSet.avatar !== undefined ? (updateSet.avatar || '') : (user.avatar || ''),
      },
    });
  } catch (error) {
    return res.status(500).json(safeError(error));
  }
});

// 6. Server-Side Module Access Verification Endpoint
router.post('/verify-access', authenticateUser, (req: AuthenticatedRequest, res: Response) => {
  const permission = req.body?.permission as PermissionKey;
  const user = req.user!;

  if (!permission) {
    return res.status(400).json({ success: false, error: 'پارامتر permission الزامی است.' });
  }

  const allowed = hasPermission(user.role, permission);

  if (!allowed) {
    const roleName = ROLE_LABELS_FA[user.role] || user.role;
    return res.status(403).json({
      success: false,
      allowed: false,
      error: `دسترسی غیرمجاز: نقش شما (${roleName}) به بخش ${permission} دسترسی ندارد.`,
      role: user.role,
      permission,
    });
  }

  return res.json({
    success: true,
    allowed: true,
    role: user.role,
    roleLabel: ROLE_LABELS_FA[user.role],
    permission,
  });
});

// 7. Get All Users (Admin-Only Server Protected, Safe Projection)
router.get('/users', authenticateUser, requireRole('admin'), async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const safeUsers = await getAllUsersSafe();
    return res.json({ success: true, users: safeUsers });
  } catch (error) {
    return res.status(500).json(safeError(error));
  }
});

// 8. Update User Role (Admin-Only Server Protected)
const roleUpdateSchema = z.object({
  role: z.enum(['developer', 'admin', 'user', 'manager', 'agent', 'accountant', 'read_only', 'pending']),
});

router.put('/users/:id/role', authenticateUser, requireRole('admin'), async (req: AuthenticatedRequest, res: Response) => {
  const targetId = Number.parseInt(req.params.id, 10);
  if (!Number.isFinite(targetId) || targetId <= 0) {
    return res.status(400).json({ success: false, error: 'شناسه کاربر نامعتبر است.' });
  }

  const parsed = roleUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ success: false, error: 'نقش کاربری نامعتبر است.' });
  }
  const newRole: UserRole = parsed.data.role;

  try {
    const targetUser = await findUserById(targetId);
    if (!targetUser) {
      return res.status(404).json({ success: false, error: 'کاربر مورد نظر یافت نشد.' });
    }

    if ((newRole === 'developer' || targetUser.role === 'developer') && req.user?.role !== 'developer') {
      return res.status(403).json({
        success: false,
        error: 'تغییر یا اعطای نقش توسعه‌دهنده (developer) فقط توسط کاربر توسعه‌دهنده مجاز است.',
      });
    }

    if (newRole !== 'admin' && targetUser.role === 'admin') {
      const admins = await db.select({ id: users.id }).from(users).where(eq(users.role, 'admin'));
      if (admins.length <= 1) {
        return res.status(400).json({ success: false, error: 'حداقل یک مدیر ارشد باید در سامانه باقی بماند.' });
      }
    }

    await db.update(users).set({ role: newRole }).where(eq(users.id, targetId));
    return res.json({ success: true, message: 'نقش کاربری با موفقیت به روزرسانی شد.' });
  } catch (error) {
    return res.status(500).json(safeError(error));
  }
});

// 8.1. Create User by Admin (Admin-Only Server Protected)
router.post('/create-user', authenticateUser, requireRole('admin'), async (req: AuthenticatedRequest, res: Response) => {
  const username = normalizeUsername(req.body?.username);
  const password = req.body?.password;
  const role = (req.body?.role || 'agent') as UserRole;
  const emailRaw = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : null;
  const phoneRaw = typeof req.body?.phone === 'string' ? req.body.phone.trim() : null;
  const q1 = typeof req.body?.q1 === 'string' ? req.body.q1.trim() : null;
  const a1 = typeof req.body?.a1 === 'string' ? req.body.a1.trim() : null;
  const q2 = typeof req.body?.q2 === 'string' ? req.body.q2.trim() : null;
  const a2 = typeof req.body?.a2 === 'string' ? req.body.a2.trim() : null;

  if (!validUsername(username)) {
    return res.status(400).json({ success: false, error: 'نام کاربری باید ۳ الی ۴۰ کاراکتر لاتین و عدد باشد.' });
  }
  if (!validPassword(password)) {
    return res.status(400).json({ success: false, error: 'رمز عبور باید حداقل ۸ کاراکتر و دارای حداقل یک حرف و یک عدد باشد.' });
  }

  const validRoles: UserRole[] = ['developer', 'admin', 'user', 'manager', 'agent', 'accountant', 'read_only', 'pending'];
  if (!validRoles.includes(role)) {
    return res.status(400).json({ success: false, error: 'نقش کاربری نامعتبر است.' });
  }
  if (role === 'developer' && req.user?.role !== 'developer') {
    return res.status(403).json({
      success: false,
      error: 'ایجاد کاربر با نقش توسعه‌دهنده فقط توسط کاربر development مجاز است.',
    });
  }

  try {
    const existing = await findUserByUsername(username);
    if (existing) {
      return res.status(409).json({ success: false, error: 'این نام کاربری قبلاً در سامانه ثبت شده است.' });
    }

    const salt = randomBytes(16).toString('base64');
    const now = Date.now();
    const inserted = await db
      .insert(users)
      .values({
        username,
        displayName: username,
        passwordHash: hashPassword(password, salt),
        salt,
        role,
        email: encryptSensitive(emailRaw),
        emailHash: createBlindIndex(emailRaw),
        phone: encryptSensitive(phoneRaw),
        phoneHash: createBlindIndex(phoneRaw),
        securityQuestion1: encryptSensitive(q1),
        securityAnswer1Hash: a1 ? hashPassword(a1.toLowerCase(), salt) : null,
        securityQuestion2: encryptSensitive(q2),
        securityAnswer2Hash: a2 ? hashPassword(a2.toLowerCase(), salt) : null,
        createdAt: now,
      })
      .returning({ id: users.id, username: users.username, role: users.role });

    const created = inserted[0];
    return res.status(201).json({
      success: true,
      message: 'کاربر با موفقیت در سرور ایجاد شد.',
      user: {
        id: created.id,
        username: created.username,
        role: created.role,
        roleLabel: ROLE_LABELS_FA[role] || role,
        email: emailRaw,
        phone: phoneRaw,
      },
    });
  } catch (error) {
    return res.status(500).json(safeError(error));
  }
});

// 9. Password Recovery Support
router.get('/security-questions/:username', async (req: Request, res: Response) => {
  const username = normalizeUsername(req.params.username);
  try {
    const user = await findUserByUsername(username);
    if (!user?.securityQuestion1 || !user?.securityQuestion2) {
      return res.status(404).json({ success: false, error: 'اطلاعات امنیتی برای این حساب کاربری یافت نشد.' });
    }
    return res.json({ success: true, q1: user.securityQuestion1, q2: user.securityQuestion2 });
  } catch (error) {
    return res.status(500).json(safeError(error));
  }
});

router.post('/recover-password', async (req: Request, res: Response) => {
  const username = normalizeUsername(req.body?.username);
  const a1 = typeof req.body?.a1 === 'string' ? req.body.a1.trim().toLowerCase() : '';
  const a2 = typeof req.body?.a2 === 'string' ? req.body.a2.trim().toLowerCase() : '';
  const newPassword = req.body?.newPassword;

  if (!username || !a1 || !a2 || !validPassword(newPassword)) {
    return res.status(400).json({ success: false, error: 'اطلاعات وارد شده نامعتبر است.' });
  }

  try {
    const user = await findUserByUsername(username);
    if (!user?.salt || !user.securityAnswer1Hash || !user.securityAnswer2Hash) {
      return res.status(400).json({ success: false, error: 'اطلاعات بازیابی امنیتی برای این حساب تکمیل نشده است.' });
    }
    if (checkLockoutResponse(user, res)) {
      return;
    }

    if (
      !verifyPassword(a1, user.salt, user.securityAnswer1Hash) ||
      !verifyPassword(a2, user.salt, user.securityAnswer2Hash)
    ) {
      await recordFailedAttempt(user);
      return res.status(400).json({ success: false, error: 'پاسخ سؤالات امنیتی نادرست است.' });
    }

    const newSalt = randomBytes(16).toString('base64');
    await db
      .update(users)
      .set({
        salt: newSalt,
        passwordHash: hashPassword(newPassword, newSalt),
        failedLoginAttempts: 0,
        lockedUntil: null,
      })
      .where(eq(users.id, user.id));

    await addServerAuditLog('password_reset_questions', 'auth', `بازیابی رمز عبور با سوالات امنیتی: ${user.username}`, user.username);
    return res.json({ success: true, message: 'رمز عبور با موفقیت تغییر یافت.' });
  } catch (error) {
    return res.status(500).json(safeError(error));
  }
});

router.post('/recover-username', async (req: Request, res: Response) => {
  const value = typeof req.body?.emailOrPhone === 'string' ? req.body.emailOrPhone.trim().toLowerCase() : '';
  if (!value) return res.status(400).json({ success: false, error: 'ایمیل یا شماره تلفن الزامی است.' });

  try {
    const matched = await findUsersByEmailOrPhone(value);
    const matches = matched.map((u) => u.username);
    if (!matches.length) return res.status(404).json({ success: false, error: 'حسابی با این مشخصات یافت نشد.' });
    return res.json({ success: true, usernames: matches });
  } catch (error) {
    return res.status(500).json(safeError(error));
  }
});

// In-Memory OTP Store for Bot & SMS Recovery
interface BotRecoveryRecord {
  code: string;
  username: string;
  phone?: string;
  expiresAt: number;
}
const botRecoveryCodes = new Map<string, BotRecoveryRecord>();

// 10. Bot Recovery: Send 5-digit OTP Code
router.post('/bot-recovery/send-code', async (req: Request, res: Response) => {
  try {
    const rawIdentifier = req.body?.identifier;
    const platform = String(req.body?.platform || 'all').toLowerCase();

    if (!rawIdentifier || typeof rawIdentifier !== 'string' || !rawIdentifier.trim()) {
      return res.status(400).json({ success: false, error: 'نام کاربری یا شماره موبایل الزامی است.' });
    }

    const cleanIdentifier = rawIdentifier.trim().toLowerCase();
    let user = await findUserByUsername(cleanIdentifier);
    if (!user) {
      const matched = await findUsersByEmailOrPhone(cleanIdentifier);
      user = matched[0] || null;
    }

    if (!user) {
      return res.status(404).json({ success: false, error: 'کاربری با این مشخصات در سامانه یافت نشد.' });
    }

    const code = String(randomInt(10000, 100000));
    const recordKey = user.username.toLowerCase();
    botRecoveryCodes.set(recordKey, {
      code,
      username: user.username,
      phone: user.phone || undefined,
      expiresAt: Date.now() + 5 * 60 * 1000,
    });

    const botSettings = await getServerSettings();
    const agencyName = botSettings?.agencyName || 'مشاورین املاک';
    const recoveryMessage =
      `🔐 سامانه املاک «${agencyName}»\n` +
      `کد بازیابی حساب کاربری شما:\n\n` +
      `🔢 کد تایید: ${code}\n\n` +
      `نام کاربری: ${user.username}\n` +
      `این کد تا ۵ دقیقه دیگر معتبر است. در صورتی که این درخواست از طرف شما نبوده، این پیام را نادیده بگیرید.`;

    const sentPlatforms: string[] = [];
    const targetPhone = user.phone || '';

    if ((platform === 'bale' || platform === 'all') && botSettings.baleToken) {
      try {
        const cleanTok = String(botSettings.baleToken).replace(/^bot/, '').trim();
        const targetChat = botSettings.adminBaleId || targetPhone;
        if (targetChat) {
          await axios.post(`https://tapi.bale.ai/bot${cleanTok}/sendMessage`, { chat_id: targetChat, text: recoveryMessage }, { timeout: 6000 });
          sentPlatforms.push('بله (Bale)');
        }
      } catch {}
    }

    if ((platform === 'telegram' || platform === 'all') && botSettings.telegramToken) {
      try {
        const cleanTok = String(botSettings.telegramToken).replace(/^bot/, '').trim();
        const targetChat = botSettings.adminTelegramId || targetPhone;
        if (targetChat) {
          await axios.post(`https://api.telegram.org/bot${cleanTok}/sendMessage`, { chat_id: targetChat, text: recoveryMessage }, { timeout: 6000 });
          sentPlatforms.push('تلگرام (Telegram)');
        }
      } catch {}
    }

    if ((platform === 'rubika' || platform === 'all') && botSettings.rubikaToken) {
      try {
        const cleanTok = String(botSettings.rubikaToken).trim();
        const targetChat = botSettings.adminRubikaId || targetPhone;
        if (targetChat) {
          await axios.post(`https://botapi.rubika.ir/v3/${cleanTok}/sendMessage`, { chat_id: targetChat, text: recoveryMessage }, { timeout: 6000 });
          sentPlatforms.push('روبیکا (Rubika)');
        }
      } catch {}
    }

    const platformNotice = sentPlatforms.length > 0 ? `ارسال شد به: ${sentPlatforms.join('، ')}` : 'کد تایید ۵ رقمی ایجاد شد.';

    return res.json({
      success: true,
      message: `کد بازیابی ارسال گردید (${platformNotice})`,
      username: user.username,
      phone: user.phone ? user.phone.replace(/(\d{4})\d{4}(\d{3})/, '$1****$2') : undefined,
      ...(process.env.NODE_ENV !== 'production' ? { testCode: code } : {}),
    });
  } catch (error) {
    return res.status(500).json(safeError(error));
  }
});

// 11. Bot Recovery: Verify OTP Code and Reset Password
router.post('/bot-recovery/verify-and-reset', async (req: Request, res: Response) => {
  try {
    const rawUsername = normalizeUsername(req.body?.username);
    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    const newPassword = req.body?.newPassword;

    if (!rawUsername || !code) {
      return res.status(400).json({ success: false, error: 'نام کاربری و کد تایید ۵ رقمی الزامی هستند.' });
    }

    const recordKey = rawUsername.toLowerCase();
    const record = botRecoveryCodes.get(recordKey);
    if (!record) {
      return res.status(400).json({ success: false, error: 'کد بازیابی یافت نشد یا منقضی شده است.' });
    }
    if (Date.now() > record.expiresAt) {
      botRecoveryCodes.delete(recordKey);
      return res.status(400).json({ success: false, error: 'کد تایید منقضی شده است.' });
    }

    const user = await findUserByUsername(rawUsername);
    if (!user) {
      return res.status(404).json({ success: false, error: 'کاربر یافت نشد.' });
    }
    if (checkLockoutResponse(user, res)) {
      return;
    }

    if (!constantTimeEquals(record.code, code)) {
      const { locked, lockedUntil } = await recordFailedAttempt(user);
      if (locked) {
        botRecoveryCodes.delete(recordKey);
        return res.status(423).json({
          success: false,
          code: 'ACCOUNT_LOCKED',
          error: 'به دلیل ۵ تلاش ناموفق، حساب کاربری به مدت ۱۵ دقیقه قفل شد.',
          lockedUntil,
        });
      }
      return res.status(400).json({ success: false, error: 'کد تایید وارد شده نادرست است.' });
    }

    if (newPassword) {
      if (!validPassword(newPassword)) {
        return res.status(400).json({ success: false, error: 'رمز عبور جدید باید حداقل ۸ کاراکتر و شامل حروف و ارقام باشد.' });
      }
      const newSalt = randomBytes(16).toString('base64');
      await db
        .update(users)
        .set({
          salt: newSalt,
          passwordHash: hashPassword(newPassword, newSalt),
          failedLoginAttempts: 0,
          lockedUntil: null,
        })
        .where(eq(users.id, user.id));
    } else {
      await resetFailedAttempts(user.id);
    }

    botRecoveryCodes.delete(recordKey);
    await addServerAuditLog('password_reset_bot', 'auth', `تایید هویت و بازنشانی از طریق بات: ${user.username}`, user.username);

    const token = createToken({ userId: user.id, username: user.username, role: user.role });
    const csrfToken = setAuthCookies(res, token);

    return res.json({
      success: true,
      csrfToken,
      message: 'هویت شما تایید و رمز عبور با موفقیت به‌روزرسانی شد.',
      user: {
        id: user.id,
        username: user.username,
        displayName: user.displayName || user.username,
        avatar: user.avatar || '',
        role: user.role,
        roleLabel: ROLE_LABELS_FA[user.role] || user.role,
        email: user.email,
        phone: user.phone,
      },
    });
  } catch (error) {
    return res.status(500).json(safeError(error));
  }
});

// 12. Bot Username Recovery
router.post('/bot-recovery/send-username', async (req: Request, res: Response) => {
  try {
    const rawValue = req.body?.phoneOrEmail;
    const platform = String(req.body?.platform || 'all').toLowerCase();

    if (!rawValue || typeof rawValue !== 'string' || !rawValue.trim()) {
      return res.status(400).json({ success: false, error: 'شماره موبایل یا ایمیل الزامی است.' });
    }

    const cleanValue = rawValue.trim().toLowerCase();
    const matched = await findUsersByEmailOrPhone(cleanValue);
    const matches = matched.map((u) => u.username);

    if (matches.length === 0) {
      return res.status(404).json({ success: false, error: 'هیچ حساب کاربری با این شماره موبایل یا ایمیل یافت نشد.' });
    }

    try {
      const botSettings = await getServerSettings();
      const msgText =
        `🏢 سامانه مشاورین املاک\n` +
        `درخواست بازیابی نام کاربری برای مشخصات شما دریافت شد.\n` +
        `نام‌های کاربری ثبت شده:\n` +
        matches.map((m) => `🔹 ${m}`).join('\n');

      if ((platform === 'bale' || platform === 'all') && botSettings.baleToken) {
        const cleanTok = String(botSettings.baleToken).replace(/^bot/, '').trim();
        const target = botSettings.adminBaleId || cleanValue;
        await axios.post(`https://tapi.bale.ai/bot${cleanTok}/sendMessage`, { chat_id: target, text: msgText }, { timeout: 5000 }).catch(() => {});
      }
      if ((platform === 'telegram' || platform === 'all') && botSettings.telegramToken) {
        const cleanTok = String(botSettings.telegramToken).replace(/^bot/, '').trim();
        const target = botSettings.adminTelegramId || cleanValue;
        await axios.post(`https://api.telegram.org/bot${cleanTok}/sendMessage`, { chat_id: target, text: msgText }, { timeout: 5000 }).catch(() => {});
      }
    } catch {}

    return res.json({
      success: true,
      usernames: matches,
      message: 'نام کاربری شما با موفقیت شناسایی شد.',
    });
  } catch (error) {
    return res.status(500).json(safeError(error));
  }
});

export default router;
