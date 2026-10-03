import { Router, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import { randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  authenticateUser,
  requireRole,
  createToken,
  hashPassword,
  verifyPassword,
  hasPermission,
  ROLE_PERMISSIONS,
  ROLE_LABELS_FA,
  type UserRole,
  type PermissionKey,
  type AuthenticatedRequest,
} from '../server/rbac.ts';
import {
  countUsers,
  countAdmins,
  createUser,
  findUserByUsername,
  findUsersByContact,
  findUserById,
  listUsers,
  updateUser,
} from '../db/user-repository.ts';

const router = Router();
const USERNAME_RE = /^[a-z0-9._-]{3,40}$/;
const PASSWORD_RE = /[A-Za-z]/;
const DIGIT_RE = /\d/;
const DEFAULT_AGENCY_ID = process.env.DEFAULT_AGENCY_ID || 'default';

const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 12, standardHeaders: true, legacyHeaders: false, message: { success: false, error: 'تعداد تلاش‌های ورود بیش از حد مجاز است. لطفاً بعداً دوباره تلاش کنید.' } });
const recoveryLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 8, standardHeaders: true, legacyHeaders: false, message: { success: false, error: 'تعداد درخواست‌های بازیابی بیش از حد مجاز است. لطفاً بعداً دوباره تلاش کنید.' } });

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
function sameSecret(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}
function normalizePhone(value: string): string {
  return value.replace(/[^0-9]/g, '');
}

router.get('/users-count', async (_req: Request, res: Response) => {
  try {
    const count = await countUsers(DEFAULT_AGENCY_ID);
    return res.json({ count, hasUsers: count > 0 });
  } catch (error) {
    return res.status(500).json(safeError(error));
  }
});

router.post('/first-admin', loginLimiter, async (req: Request, res: Response) => {
  const username = normalizeUsername(req.body?.username);
  const password = req.body?.password;
  if (!validUsername(username)) return res.status(400).json({ success: false, error: 'نام کاربری باید ۳ الی ۴۰ کاراکتر لاتین و عدد باشد.' });
  if (!validPassword(password)) return res.status(400).json({ success: false, error: 'رمز عبور باید حداقل ۸ کاراکتر و دارای حداقل یک حرف و یک عدد باشد.' });

  try {
    if (await countUsers(DEFAULT_AGENCY_ID) > 0) {
      return res.status(400).json({ success: false, error: 'حساب مدیر اولیه قبلاً ایجاد شده است.' });
    }
    const salt = randomBytes(16).toString('base64');
    const now = Date.now();
    const user = await createUser({
      agencyId: DEFAULT_AGENCY_ID,
      username,
      passwordHash: hashPassword(password, salt),
      salt,
      role: 'admin',
      createdAt: now,
      lastLoginAt: now,
      email: typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : undefined,
      phone: typeof req.body?.phone === 'string' ? req.body.phone.trim() : undefined,
    });
    const token = createToken({ userId: user.id, username: user.username, role: user.role, agencyId: user.agencyId });
    return res.status(201).json({
      success: true, token,
      user: { id: user.id, username: user.username, role: user.role, roleLabel: ROLE_LABELS_FA.admin },
      permissions: ROLE_PERMISSIONS.admin
    });
  } catch (error) {
    return res.status(500).json(safeError(error));
  }
});

router.post('/login', loginLimiter, async (req: Request, res: Response) => {
  const username = normalizeUsername(req.body?.username);
  const password = req.body?.password;
  if (!username || typeof password !== 'string') return res.status(400).json({ success: false, error: 'نام کاربری و رمز عبور الزامی است.' });

  try {
    const user = await findUserByUsername(username);
    if (!user || !user.passwordHash || !user.salt || !verifyPassword(password, user.salt, user.passwordHash)) {
      return res.status(401).json({ success: false, error: 'نام کاربری یا رمز عبور اشتباه است.' });
    }
    if (user.role === 'pending') {
      return res.status(403).json({ success: false, error: 'حساب کاربری شما توسط مدیر ارشد تایید نشده است. لطفاً منتظر بمانید.', code: 'ACCOUNT_PENDING' });
    }
    await updateUser(user.id, { lastLoginAt: Date.now() });
    const token = createToken({ userId: user.id, username: user.username, role: user.role, agencyId: user.agencyId });
    return res.json({
      success: true, token,
      user: { id: user.id, username: user.username, role: user.role, roleLabel: ROLE_LABELS_FA[user.role], email: user.email, phone: user.phone },
      permissions: ROLE_PERMISSIONS[user.role] || []
    });
  } catch (error) {
    return res.status(500).json(safeError(error));
  }
});

router.post('/register', loginLimiter, async (req: Request, res: Response) => {
  const username = normalizeUsername(req.body?.username);
  const password = req.body?.password;
  if (!validUsername(username) || !validPassword(password)) {
    return res.status(400).json({ success: false, error: 'نام کاربری یا رمز عبور مطابق با استانداردهای امنیتی نیست.' });
  }
  try {
    if (await findUserByUsername(username)) {
      return res.status(409).json({ success: false, error: 'این نام کاربری قبلاً در سامانه ثبت شده است.' });
    }
    const salt = randomBytes(16).toString('base64');
    await createUser({
      agencyId: DEFAULT_AGENCY_ID,
      username,
      passwordHash: hashPassword(password, salt),
      salt,
      role: 'pending',
      securityQuestion1: typeof req.body?.q1 === 'string' ? req.body.q1.trim() : undefined,
      securityAnswer1Hash: typeof req.body?.a1 === 'string' ? hashPassword(req.body.a1.trim().toLowerCase(), salt) : undefined,
      securityQuestion2: typeof req.body?.q2 === 'string' ? req.body.q2.trim() : undefined,
      securityAnswer2Hash: typeof req.body?.a2 === 'string' ? hashPassword(req.body.a2.trim().toLowerCase(), salt) : undefined,
      email: typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : undefined,
      phone: typeof req.body?.phone === 'string' ? req.body.phone.trim() : undefined,
      createdAt: Date.now(),
    });
    return res.status(201).json({ success: true, message: 'ثبت‌نام با موفقیت انجام شد. پس از تایید توسط مدیر سیستم می‌توانید وارد شوید.' });
  } catch (error) {
    return res.status(500).json(safeError(error));
  }
});

router.get('/me', authenticateUser, (req: AuthenticatedRequest, res: Response) => {
  if (!req.user) return res.status(401).json({ success: false, authenticated: false });
  return res.json({
    success: true, authenticated: true,
    user: { id: req.user.id, username: req.user.username, role: req.user.role, roleLabel: ROLE_LABELS_FA[req.user.role], email: req.user.email, phone: req.user.phone, agencyId: req.user.agencyId },
    permissions: ROLE_PERMISSIONS[req.user.role] || []
  });
});

router.post('/verify-access', authenticateUser, (req: AuthenticatedRequest, res: Response) => {
  const permission = req.body?.permission as PermissionKey;
  if (!permission) return res.status(400).json({ success: false, error: 'پارامتر permission الزامی است.' });
  const user = req.user!;
  if (!hasPermission(user.role, permission)) {
    return res.status(403).json({ success: false, allowed: false, error: `دسترسی غیرمجاز: نقش شما (${ROLE_LABELS_FA[user.role] || user.role}) به بخش ${permission} دسترسی ندارد.`, role: user.role, permission });
  }
  return res.json({ success: true, allowed: true, role: user.role, roleLabel: ROLE_LABELS_FA[user.role], permission });
});

router.get('/users', authenticateUser, requireRole('admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const list = await listUsers(req.user!.agencyId);
    return res.json({ success: true, users: list.map(u => ({ id: u.id, username: u.username, role: u.role, roleLabel: ROLE_LABELS_FA[u.role], email: u.email, phone: u.phone, createdAt: u.createdAt, lastLoginAt: u.lastLoginAt })) });
  } catch (error) {
    return res.status(500).json(safeError(error));
  }
});

router.put('/users/:id/role', authenticateUser, requireRole('admin'), async (req: AuthenticatedRequest, res: Response) => {
  const targetId = Number.parseInt(req.params.id, 10);
  const newRole = req.body?.role as UserRole;
  const validRoles: UserRole[] = ['admin', 'manager', 'agent', 'accountant', 'read_only', 'pending'];
  if (!Number.isInteger(targetId) || !validRoles.includes(newRole)) return res.status(400).json({ success: false, error: 'نقش کاربری نامعتبر است.' });

  try {
    const target = await findUserById(targetId);
    if (!target || target.agencyId !== req.user!.agencyId) return res.status(404).json({ success: false, error: 'کاربر مورد نظر یافت نشد.' });
    if (newRole !== 'admin' && target.role === 'admin' && await countAdmins(req.user!.agencyId) <= 1) {
      return res.status(400).json({ success: false, error: 'حداقل یک مدیر ارشد باید در سامانه باقی بماند.' });
    }
    await updateUser(target.id, { role: newRole });
    return res.json({ success: true, message: 'نقش کاربری با موفقیت به روزرسانی شد.' });
  } catch (error) {
    return res.status(500).json(safeError(error));
  }
});

router.get('/security-questions/:username', async (req: Request, res: Response) => {
  const username = normalizeUsername(req.params.username);
  try {
    const user = await findUserByUsername(username);
    if (!user?.securityQuestion1 || !user?.securityQuestion2) return res.status(404).json({ success: false, error: 'اطلاعات امنیتی برای این حساب کاربری یافت نشد.' });
    return res.json({ success: true, q1: user.securityQuestion1, q2: user.securityQuestion2 });
  } catch (error) {
    return res.status(500).json(safeError(error));
  }
});

router.post('/recover-password', recoveryLimiter, async (req: Request, res: Response) => {
  const username = normalizeUsername(req.body?.username);
  const a1 = typeof req.body?.a1 === 'string' ? req.body.a1.trim().toLowerCase() : '';
  const a2 = typeof req.body?.a2 === 'string' ? req.body.a2.trim().toLowerCase() : '';
  const newPassword = req.body?.newPassword;
  if (!username || !a1 || !a2 || !validPassword(newPassword)) return res.status(400).json({ success: false, error: 'اطلاعات وارد شده نامعتبر است.' });

  try {
    const user = await findUserByUsername(username);
    if (!user?.salt || !user.securityAnswer1Hash || !user.securityAnswer2Hash) return res.status(400).json({ success: false, error: 'اطلاعات بازیابی امنیتی برای این حساب تکمیل نشده است.' });
    if (!verifyPassword(a1, user.salt, user.securityAnswer1Hash) || !verifyPassword(a2, user.salt, user.securityAnswer2Hash)) {
      return res.status(400).json({ success: false, error: 'پاسخ سؤالات امنیتی نادرست است.' });
    }
    const newSalt = randomBytes(16).toString('base64');
    await updateUser(user.id, { salt: newSalt, passwordHash: hashPassword(newPassword, newSalt) });
    return res.json({ success: true, message: 'رمز عبور با موفقیت تغییر یافت.' });
  } catch (error) {
    return res.status(500).json(safeError(error));
  }
});

router.post('/recover-username', recoveryLimiter, async (req: Request, res: Response) => {
  const value = typeof req.body?.emailOrPhone === 'string' ? req.body.emailOrPhone.trim().toLowerCase() : '';
  if (!value) return res.status(400).json({ success: false, error: 'ایمیل یا شماره تلفن الزامی است.' });
  try {
    const matches = await findUsersByContact(value);
    return res.json({ success: true, message: 'اگر حسابی با این مشخصات وجود داشته باشد، اطلاعات بازیابی ارسال خواهد شد.' });
  } catch (error) {
    return res.status(500).json(safeError(error));
  }
});

interface BotRecoveryRecord {
  code: string;
  username: string;
  phone?: string;
  expiresAt: number;
  attempts: number;
}
const botRecoveryCodes = new Map<string, BotRecoveryRecord>();

router.post('/bot-recovery/send-code', recoveryLimiter, async (req: Request, res: Response) => {
  try {
    const rawIdentifier = req.body?.identifier;
    const platform = (req.body?.platform || 'all').toLowerCase();
    if (!rawIdentifier || typeof rawIdentifier !== 'string' || !rawIdentifier.trim()) {
      return res.status(400).json({ success: false, error: 'نام کاربری یا شماره موبایل الزامی است.' });
    }

    const cleanIdentifier = rawIdentifier.trim().toLowerCase();
    const user = (await findUserByUsername(cleanIdentifier))
      || (await findUsersByContact(cleanIdentifier))[0];
    if (!user) return res.json({ success: true, message: 'اگر مشخصات واردشده معتبر باشد، کد بازیابی به کانال ثبت‌شده ارسال می‌شود.' });

    const code = randomInt(10000, 100000).toString();
    botRecoveryCodes.set(user.username, { code, username: user.username, phone: user.phone, expiresAt: Date.now() + 5 * 60 * 1000, attempts: 0 });

    let botSettings: any = null;
    try {
      const settingsPath = path.join(process.cwd(), 'bot-settings.json');
      if (fs.existsSync(settingsPath)) botSettings = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
    } catch {}

    const recoveryMessage = `🔐 سامانه املاک
کد بازیابی حساب کاربری شما: ${code}
نام کاربری: ${user.username}
این کد تا ۵ دقیقه دیگر معتبر است.`;

    if (botSettings) {
      const axios = (await import('axios')).default;
      const target = user.phone || '';
      if ((platform === 'bale' || platform === 'all') && botSettings.baleToken && botSettings.adminBaleId) {
        try { await axios.post(`https://tapi.bale.ai/bot${botSettings.baleToken.replace(/^bot/, '').trim()}/sendMessage`, { chat_id: botSettings.adminBaleId || target, text: recoveryMessage }, { timeout: 6000 }); } catch {}
      }
      if ((platform === 'telegram' || platform === 'all') && botSettings.telegramToken && botSettings.adminTelegramId) {
        try { await axios.post(`https://api.telegram.org/bot${botSettings.telegramToken.replace(/^bot/, '').trim()}/sendMessage`, { chat_id: botSettings.adminTelegramId || target, text: recoveryMessage }, { timeout: 6000 }); } catch {}
      }
      if ((platform === 'rubika' || platform === 'all') && botSettings.rubikaToken && botSettings.adminRubikaId) {
        try { await axios.post(`https://botapi.rubika.ir/v3/${botSettings.rubikaToken.trim()}/sendMessage`, { chat_id: botSettings.adminRubikaId || target, text: recoveryMessage }, { timeout: 6000 }); } catch {}
      }
    }

    return res.json({ success: true, message: 'اگر مشخصات واردشده معتبر باشد، کد بازیابی به کانال ثبت‌شده ارسال می‌شود.' });
  } catch (error) {
    return res.status(500).json(safeError(error));
  }
});

router.post('/bot-recovery/verify-and-reset', recoveryLimiter, async (req: Request, res: Response) => {
  try {
    const username = normalizeUsername(req.body?.username);
    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    const newPassword = req.body?.newPassword;
    if (!username || !code) return res.status(400).json({ success: false, error: 'نام کاربری و کد تایید ۵ رقمی الزامی هستند.' });

    const record = botRecoveryCodes.get(username);
    if (!record || Date.now() > record.expiresAt) {
      botRecoveryCodes.delete(username);
      return res.status(400).json({ success: false, error: 'کد بازیابی یافت نشد یا منقضی شده است. لطفاً مجدداً درخواست دهید.' });
    }

    record.attempts += 1;
    if (!sameSecret(code, record.code)) {
      if (record.attempts >= 5) botRecoveryCodes.delete(username);
      return res.status(400).json({ success: false, error: 'کد تایید وارد شده نادرست است.' });
    }

    const user = await findUserByUsername(username);
    if (!user) return res.status(400).json({ success: false, error: 'اطلاعات بازیابی نامعتبر است.' });

    if (newPassword !== undefined) {
      if (!validPassword(newPassword)) return res.status(400).json({ success: false, error: 'رمز عبور جدید باید حداقل ۸ کاراکتر و شامل حروف و ارقام باشد.' });
      const salt = randomBytes(16).toString('base64');
      await updateUser(user.id, { salt, passwordHash: hashPassword(newPassword, salt) });
    }

    botRecoveryCodes.delete(username);
    const token = createToken({ userId: user.id, username: user.username, role: user.role, agencyId: user.agencyId });
    return res.json({
      success: true,
      message: 'هویت شما تایید و رمز عبور با موفقیت به‌روزرسانی شد.',
      token,
      user: { id: user.id, username: user.username, role: user.role, roleLabel: ROLE_LABELS_FA[user.role], email: user.email, phone: user.phone },
      permissions: ROLE_PERMISSIONS[user.role] || []
    });
  } catch (error) {
    return res.status(500).json(safeError(error));
  }
});

router.post('/bot-recovery/send-username', recoveryLimiter, async (req: Request, res: Response) => {
  try {
    const rawValue = req.body?.phoneOrEmail;
    if (!rawValue || typeof rawValue !== 'string' || !rawValue.trim()) {
      return res.status(400).json({ success: false, error: 'شماره موبایل یا ایمیل الزامی است.' });
    }
    const matches = await findUsersByContact(rawValue.trim());
    if (!matches.length) return res.json({ success: true, message: 'اگر حسابی با این مشخصات وجود داشته باشد، اطلاعات بازیابی ارسال خواهد شد.' });

    let botSettings: any = null;
    try {
      const settingsPath = path.join(process.cwd(), 'bot-settings.json');
      if (fs.existsSync(settingsPath)) botSettings = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
    } catch {}

    const msgText = `🏢 سامانه مشاورین املاک
درخواست بازیابی نام کاربری برای مشخصات شما دریافت شد.`;

    if (botSettings) {
      const axios = (await import('axios')).default;
      if (botSettings.baleToken && botSettings.adminBaleId) {
        try { await axios.post(`https://tapi.bale.ai/bot${botSettings.baleToken.replace(/^bot/, '').trim()}/sendMessage`, { chat_id: botSettings.adminBaleId, text: msgText }, { timeout: 5000 }); } catch {}
      }
      if (botSettings.telegramToken && botSettings.adminTelegramId) {
        try { await axios.post(`https://api.telegram.org/bot${botSettings.telegramToken.replace(/^bot/, '').trim()}/sendMessage`, { chat_id: botSettings.adminTelegramId, text: msgText }, { timeout: 5000 }); } catch {}
      }
    }
    return res.json({ success: true, message: 'اگر حسابی با این مشخصات وجود داشته باشد، اطلاعات بازیابی ارسال خواهد شد.' });
  } catch (error) {
    return res.status(500).json(safeError(error));
  }
});

export default router;
