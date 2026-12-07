import { Router, type Request, type Response } from 'express';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { 
  authenticateUser, 
  requireRole, 
  createToken, 
  hashPassword, 
  verifyPassword, 
  hasPermission,
  readServerUsers,
  saveServerUsers,
  ROLE_PERMISSIONS,
  ROLE_LABELS_FA,
  type UserRole, 
  type PermissionKey,
  type AuthenticatedRequest,
  type StoredServerUser
} from '../server/rbac.ts';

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

// 1. Check if first run / account count
router.get('/users-count', (_req: Request, res: Response) => {
  try {
    const list = readServerUsers();
    return res.json({ count: list.length, hasUsers: list.length > 0 });
  } catch (error) {
    return res.json({ count: 0, hasUsers: false });
  }
});

// 2. Create Initial Administrator Account (One-Time Setup)
router.post('/first-admin', (req: Request, res: Response) => {
  const username = normalizeUsername(req.body?.username);
  const password = req.body?.password;

  if (!validUsername(username)) {
    return res.status(400).json({ success: false, error: 'نام کاربری باید ۳ الی ۴۰ کاراکتر لاتین و عدد باشد.' });
  }
  if (!validPassword(password)) {
    return res.status(400).json({ success: false, error: 'رمز عبور باید حداقل ۸ کاراکتر و دارای حداقل یک حرف و یک عدد باشد.' });
  }

  try {
    const usersList = readServerUsers();
    if (usersList.length > 0) {
      return res.status(400).json({ success: false, error: 'حساب مدیر اولیه قبلاً ایجاد شده است.' });
    }

    const salt = randomBytes(16).toString('base64');
    const passwordHash = hashPassword(password, salt);
    const now = Date.now();
    const newUserId = 1;

    const newAdmin: StoredServerUser = {
      id: newUserId,
      username,
      passwordHash,
      salt,
      role: 'admin',
      createdAt: now,
      lastLoginAt: now,
      email: typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : undefined,
      phone: typeof req.body?.phone === 'string' ? req.body.phone.trim() : undefined,
    };

    usersList.push(newAdmin);
    saveServerUsers(usersList);

    const token = createToken({ userId: newUserId, username, role: 'admin' });

    return res.status(201).json({
      success: true,
      token,
      user: {
        id: newUserId,
        username,
        role: 'admin',
        roleLabel: ROLE_LABELS_FA['admin'],
      },
      permissions: ROLE_PERMISSIONS['admin']
    });
  } catch (error) {
    return res.status(500).json(safeError(error));
  }
});

// 3. User Login with Server-Side Verification and Token Issuance
router.post('/login', (req: Request, res: Response) => {
  const username = normalizeUsername(req.body?.username);
  const password = req.body?.password;

  if (!username || !password || typeof password !== 'string') {
    return res.status(400).json({ success: false, error: 'نام کاربری و رمز عبور الزامی است.' });
  }

  try {
    const usersList = readServerUsers();
    const user = usersList.find(u => u.username === username);

    if (!user) {
      return res.status(401).json({ success: false, error: 'نام کاربری یا رمز عبور اشتباه است.' });
    }

    if (!user.passwordHash || !user.salt) {
      return res.status(401).json({
        success: false,
        code: 'PASSWORD_SETUP_REQUIRED',
        error: 'برای این حساب هنوز رمز عبور اولیه تعیین نشده است. لطفاً ابتدا رمز عبور تعیین کنید.'
      });
    }

    const isValid = verifyPassword(password, user.salt, user.passwordHash);
    if (!isValid) {
      return res.status(401).json({ success: false, error: 'نام کاربری یا رمز عبور اشتباه است.' });
    }

    const role = user.role || 'pending';
    if (role === 'pending') {
      return res.status(403).json({
        success: false,
        error: 'حساب کاربری شما توسط مدیر ارشد تایید نشده است. لطفاً منتظر بمانید.',
        code: 'ACCOUNT_PENDING'
      });
    }

    user.lastLoginAt = Date.now();
    saveServerUsers(usersList);

    const token = createToken({ userId: user.id, username: user.username, role });

    return res.json({
      success: true,
      token,
      user: {
        id: user.id,
        username: user.username,
        displayName: user.displayName || user.username,
        role,
        roleLabel: ROLE_LABELS_FA[role] || role,
        email: user.email,
        phone: user.phone
      },
      permissions: ROLE_PERMISSIONS[role] || []
    });
  } catch (error) {
    return res.status(500).json(safeError(error));
  }
});

// 3.1. Get Available Users for Passwordless Selection Mode
router.get('/available-users', (_req: Request, res: Response) => {
  try {
    let authEnabled = false;
    try {
      const settingsPath = path.join(process.cwd(), 'bot-settings.json');
      if (fs.existsSync(settingsPath)) {
        const botSettings = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
        authEnabled = botSettings?.authEnabled === true;
      }
    } catch {}

    const list = readServerUsers();
    const coreOrder = ['development', 'management', 'user'];
    const selectable = list
      .filter(u => u.role !== 'pending')
      .filter(u => coreOrder.includes(u.username.toLowerCase()) || u.role === 'developer' || u.role === 'user')
      .sort((a, b) => {
        const ia = coreOrder.indexOf(a.username.toLowerCase());
        const ib = coreOrder.indexOf(b.username.toLowerCase());
        const oa = ia === -1 ? 99 : ia;
        const ob = ib === -1 ? 99 : ib;
        return oa - ob || a.id - b.id;
      })
      .map(u => ({
        id: u.id,
        username: u.username,
        displayName: u.displayName || (u.username === 'management' ? 'management/admin' : u.username),
        role: u.role,
        roleLabel: ROLE_LABELS_FA[u.role] || u.role,
        description: u.description || '',
        needsPasswordSetup: !u.passwordHash,
        permissions: ROLE_PERMISSIONS[u.role] || []
      }));

    return res.json({
      success: true,
      authEnabled,
      users: selectable
    });
  } catch (error) {
    return res.status(500).json(safeError(error));
  }
});

// 3.1.1. Claim / Set Initial Password for an unclaimed core account (only when passwordHash is empty)
router.post('/claim-password', (req: Request, res: Response) => {
  const username = normalizeUsername(req.body?.username);
  const password = req.body?.password;

  if (!username || !validPassword(password)) {
    return res.status(400).json({
      success: false,
      error: 'نام کاربری معتبر و رمز عبور حداقل ۸ کاراکتر شامل حروف و عدد الزامی است.'
    });
  }

  try {
    const usersList = readServerUsers();
    const user = usersList.find(u => u.username.toLowerCase() === username);
    if (!user) {
      return res.status(404).json({ success: false, error: 'حساب کاربری یافت نشد.' });
    }
    if (user.passwordHash && user.salt) {
      return res.status(409).json({ success: false, error: 'برای این حساب قبلاً رمز عبور ثبت شده است.' });
    }

    const salt = randomBytes(16).toString('base64');
    user.salt = salt;
    user.passwordHash = hashPassword(password, salt);
    user.lastLoginAt = Date.now();
    saveServerUsers(usersList);

    const role = user.role || 'user';
    const token = createToken({ userId: user.id, username: user.username, role });

    return res.json({
      success: true,
      token,
      user: {
        id: user.id,
        username: user.username,
        displayName: user.displayName || user.username,
        role,
        roleLabel: ROLE_LABELS_FA[role] || role,
        email: user.email,
        phone: user.phone
      },
      permissions: ROLE_PERMISSIONS[role] || []
    });
  } catch (error) {
    return res.status(500).json(safeError(error));
  }
});

// 3.2. Passwordless User Selection Login (Active when authEnabled is false)
router.post('/select-user', (req: Request, res: Response) => {
  const username = normalizeUsername(req.body?.username);
  if (!username) {
    return res.status(400).json({ success: false, error: 'انتخاب نام کاربری الزامی است.' });
  }

  try {
    // Check if password login is explicitly enforced in server settings
    try {
      const settingsPath = path.join(process.cwd(), 'bot-settings.json');
      if (fs.existsSync(settingsPath)) {
        const botSettings = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
        if (botSettings?.authEnabled === true) {
          return res.status(403).json({
            success: false,
            error: 'ورود با نام کاربری و رمز عبور در تنظیمات فعال شده است. لطفاً با رمز عبور وارد شوید.'
          });
        }
      }
    } catch {}

    const usersList = readServerUsers();
    const user = usersList.find(u => u.username.toLowerCase() === username);

    if (!user) {
      return res.status(404).json({ success: false, error: 'کاربر انتخاب‌شده در سامانه یافت نشد.' });
    }

    const role = user.role || 'pending';
    if (role === 'pending') {
      return res.status(403).json({
        success: false,
        error: 'این حساب کاربری در انتظار تأیید است.',
        code: 'ACCOUNT_PENDING'
      });
    }

    user.lastLoginAt = Date.now();
    saveServerUsers(usersList);

    const token = createToken({ userId: user.id, username: user.username, role });

    return res.json({
      success: true,
      token,
      user: {
        id: user.id,
        username: user.username,
        displayName: user.displayName || user.username,
        role,
        roleLabel: ROLE_LABELS_FA[role] || role,
        email: user.email,
        phone: user.phone
      },
      permissions: ROLE_PERMISSIONS[role] || []
    });
  } catch (error) {
    return res.status(500).json(safeError(error));
  }
});

// 4. Register Account (New users start as 'pending')
router.post('/register', (req: Request, res: Response) => {
  const username = normalizeUsername(req.body?.username);
  const password = req.body?.password;

  if (!validUsername(username) || !validPassword(password)) {
    return res.status(400).json({ success: false, error: 'نام کاربری یا رمز عبور مطابق با استانداردهای امنیتی نیست.' });
  }

  try {
    const usersList = readServerUsers();
    if (usersList.some(u => u.username === username)) {
      return res.status(409).json({ success: false, error: 'این نام کاربری قبلاً در سامانه ثبت شده است.' });
    }

    const salt = randomBytes(16).toString('base64');
    const now = Date.now();
    const nextId = usersList.length > 0 ? Math.max(...usersList.map(u => u.id)) + 1 : 1;

    const newUser: StoredServerUser = {
      id: nextId,
      username,
      passwordHash: hashPassword(password, salt),
      salt,
      role: 'pending', // Starts in pending review by default
      securityQuestion1: typeof req.body?.q1 === 'string' ? req.body.q1.trim() : undefined,
      securityAnswer1Hash: typeof req.body?.a1 === 'string' ? hashPassword(req.body.a1.trim().toLowerCase(), salt) : undefined,
      securityQuestion2: typeof req.body?.q2 === 'string' ? req.body.q2.trim() : undefined,
      securityAnswer2Hash: typeof req.body?.a2 === 'string' ? hashPassword(req.body.a2.trim().toLowerCase(), salt) : undefined,
      email: typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : undefined,
      phone: typeof req.body?.phone === 'string' ? req.body.phone.trim() : undefined,
      createdAt: now,
    };

    usersList.push(newUser);
    saveServerUsers(usersList);

    return res.status(201).json({
      success: true,
      message: 'ثبت‌نام با موفقیت انجام شد. پس از تایید توسط مدیر سیستم می‌توانید وارد شوید.'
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

  return res.json({
    success: true,
    authenticated: true,
    user: {
      id: req.user.id,
      username: req.user.username,
      role: req.user.role,
      roleLabel: ROLE_LABELS_FA[req.user.role] || req.user.role,
      email: req.user.email,
      phone: req.user.phone,
    },
    permissions: ROLE_PERMISSIONS[req.user.role] || []
  });
});

// 6. Server-Side Module Access Verification Endpoint
// Used by ProtectedRoute before rendering sensitive UI modules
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
      permission
    });
  }

  return res.json({
    success: true,
    allowed: true,
    role: user.role,
    roleLabel: ROLE_LABELS_FA[user.role],
    permission
  });
});

// 7. Get All Users (Admin-Only Server Protected)
router.get('/users', authenticateUser, requireRole('admin'), (_req: AuthenticatedRequest, res: Response) => {
  try {
    const list = readServerUsers();
    const formatted = list.map(u => ({
      id: u.id,
      username: u.username,
      role: u.role,
      roleLabel: ROLE_LABELS_FA[u.role] || u.role,
      email: u.email,
      phone: u.phone,
      createdAt: u.createdAt,
      lastLoginAt: u.lastLoginAt
    }));

    return res.json({ success: true, users: formatted });
  } catch (error) {
    return res.status(500).json(safeError(error));
  }
});

// 8. Update User Role (Admin-Only Server Protected)
router.put('/users/:id/role', authenticateUser, requireRole('admin'), (req: AuthenticatedRequest, res: Response) => {
  const targetId = parseInt(req.params.id);
  const newRole = req.body?.role as UserRole;

  const validRoles: UserRole[] = ['developer', 'admin', 'user', 'manager', 'agent', 'accountant', 'read_only', 'pending'];
  if (!validRoles.includes(newRole)) {
    return res.status(400).json({ success: false, error: 'نقش کاربری نامعتبر است.' });
  }

  try {
    const usersList = readServerUsers();
    const targetUser = usersList.find(u => u.id === targetId);
    if (!targetUser) {
      return res.status(404).json({ success: false, error: 'کاربر مورد نظر یافت نشد.' });
    }

    if ((newRole === 'developer' || targetUser.role === 'developer') && req.user?.role !== 'developer') {
      return res.status(403).json({
        success: false,
        error: 'تغییر یا اعطای نقش توسعه‌دهنده (developer) فقط توسط کاربر توسعه‌دهنده مجاز است.'
      });
    }

    // Prevent demoting the last admin
    if (newRole !== 'admin' && targetUser.role === 'admin') {
      const adminCount = usersList.filter(u => u.role === 'admin').length;
      if (adminCount <= 1) {
        return res.status(400).json({ success: false, error: 'حداقل یک مدیر ارشد باید در سامانه باقی بماند.' });
      }
    }

    targetUser.role = newRole;
    saveServerUsers(usersList);

    return res.json({ success: true, message: 'نقش کاربری با موفقیت به روزرسانی شد.' });
  } catch (error) {
    return res.status(500).json(safeError(error));
  }
});

// 8.1. Create User by Admin (Admin-Only Server Protected)
router.post('/create-user', authenticateUser, requireRole('admin'), (req: AuthenticatedRequest, res: Response) => {
  const username = normalizeUsername(req.body?.username);
  const password = req.body?.password;
  const role = (req.body?.role || 'agent') as UserRole;
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : undefined;
  const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : undefined;
  const q1 = typeof req.body?.q1 === 'string' ? req.body.q1.trim() : undefined;
  const a1 = typeof req.body?.a1 === 'string' ? req.body.a1.trim() : undefined;
  const q2 = typeof req.body?.q2 === 'string' ? req.body.q2.trim() : undefined;
  const a2 = typeof req.body?.a2 === 'string' ? req.body.a2.trim() : undefined;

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
    return res.status(403).json({ success: false, error: 'ایجاد کاربر با نقش توسعه‌دهنده فقط توسط کاربر development مجاز است.' });
  }

  try {
    const usersList = readServerUsers();
    if (usersList.some(u => u.username === username)) {
      return res.status(409).json({ success: false, error: 'این نام کاربری قبلاً در سامانه ثبت شده است.' });
    }

    const salt = randomBytes(16).toString('base64');
    const now = Date.now();
    const nextId = usersList.length > 0 ? Math.max(...usersList.map(u => u.id)) + 1 : 1;

    const newUser: StoredServerUser = {
      id: nextId,
      username,
      passwordHash: hashPassword(password, salt),
      salt,
      role,
      email,
      phone,
      securityQuestion1: q1,
      securityAnswer1Hash: a1 ? hashPassword(a1.toLowerCase(), salt) : undefined,
      securityQuestion2: q2,
      securityAnswer2Hash: a2 ? hashPassword(a2.toLowerCase(), salt) : undefined,
      createdAt: now,
    };

    usersList.push(newUser);
    saveServerUsers(usersList);

    return res.status(201).json({
      success: true,
      message: 'کاربر با موفقیت در سرور ایجاد شد.',
      user: {
        id: newUser.id,
        username: newUser.username,
        role: newUser.role,
        roleLabel: ROLE_LABELS_FA[newUser.role] || newUser.role,
        email: newUser.email,
        phone: newUser.phone
      }
    });
  } catch (error) {
    return res.status(500).json(safeError(error));
  }
});

// 9. Password Recovery Support
router.get('/security-questions/:username', (req: Request, res: Response) => {
  const username = normalizeUsername(req.params.username);
  try {
    const usersList = readServerUsers();
    const user = usersList.find(u => u.username === username);
    if (!user?.securityQuestion1 || !user?.securityQuestion2) {
      return res.status(404).json({ success: false, error: 'اطلاعات امنیتی برای این حساب کاربری یافت نشد.' });
    }
    return res.json({ success: true, q1: user.securityQuestion1, q2: user.securityQuestion2 });
  } catch (error) { 
    return res.status(500).json(safeError(error)); 
  }
});

router.post('/recover-password', (req: Request, res: Response) => {
  const username = normalizeUsername(req.body?.username);
  const a1 = typeof req.body?.a1 === 'string' ? req.body.a1.trim().toLowerCase() : '';
  const a2 = typeof req.body?.a2 === 'string' ? req.body.a2.trim().toLowerCase() : '';
  const newPassword = req.body?.newPassword;

  if (!username || !a1 || !a2 || !validPassword(newPassword)) {
    return res.status(400).json({ success: false, error: 'اطلاعات وارد شده نامعتبر است.' });
  }

  try {
    const usersList = readServerUsers();
    const user = usersList.find(u => u.username === username);
    if (!user?.salt || !user.securityAnswer1Hash || !user.securityAnswer2Hash) {
      return res.status(400).json({ success: false, error: 'اطلاعات بازیابی امنیتی برای این حساب تکمیل نشده است.' });
    }

    if (!verifyPassword(a1, user.salt, user.securityAnswer1Hash) || !verifyPassword(a2, user.salt, user.securityAnswer2Hash)) {
      return res.status(400).json({ success: false, error: 'پاسخ سؤالات امنیتی نادرست است.' });
    }

    const newSalt = randomBytes(16).toString('base64');
    user.salt = newSalt;
    user.passwordHash = hashPassword(newPassword, newSalt);
    saveServerUsers(usersList);

    return res.json({ success: true, message: 'رمز عبور با موفقیت تغییر یافت.' });
  } catch (error) { 
    return res.status(500).json(safeError(error)); 
  }
});

router.post('/recover-username', (req: Request, res: Response) => {
  const value = typeof req.body?.emailOrPhone === 'string' ? req.body.emailOrPhone.trim().toLowerCase() : '';
  if (!value) return res.status(400).json({ success: false, error: 'ایمیل یا شماره تلفن الزامی است.' });
  try {
    const usersList = readServerUsers();
    const matches = usersList.filter(u => u.email?.toLowerCase() === value || u.phone === value).map(u => u.username);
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

// 10. Bot Recovery: Send 5-digit OTP Code via Telegram, Bale, Rubika or SMS
router.post('/bot-recovery/send-code', async (req: Request, res: Response) => {
  try {
    const rawIdentifier = req.body?.identifier;
    const platform = (req.body?.platform || 'all').toLowerCase(); // 'bale' | 'telegram' | 'rubika' | 'all'

    if (!rawIdentifier || typeof rawIdentifier !== 'string' || !rawIdentifier.trim()) {
      return res.status(400).json({ success: false, error: 'نام کاربری یا شماره موبایل الزامی است.' });
    }

    const cleanIdentifier = rawIdentifier.trim().toLowerCase();
    const usersList = readServerUsers();
    const user = usersList.find(u => 
      u.username.toLowerCase() === cleanIdentifier || 
      (u.phone && u.phone.replace(/[^0-9]/g, '') === cleanIdentifier.replace(/[^0-9]/g, '')) ||
      (u.email && u.email.toLowerCase() === cleanIdentifier)
    );

    if (!user) {
      return res.status(404).json({ success: false, error: 'کاربری با این مشخصات در سامانه یافت نشد.' });
    }

    // Generate random 5-digit OTP code
    const code = Math.floor(10000 + Math.random() * 90000).toString();
    const recordKey = user.username.toLowerCase();
    botRecoveryCodes.set(recordKey, {
      code,
      username: user.username,
      phone: user.phone,
      expiresAt: Date.now() + 5 * 60 * 1000 // 5 minutes validity
    });

    // Load bot settings if available
    let botSettings: any = null;
    try {
      const settingsPath = path.join(process.cwd(), 'bot-settings.json');
      if (fs.existsSync(settingsPath)) {
        botSettings = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
      }
    } catch (e) {
      // ignore
    }

    const agencyName = botSettings?.agencyName || 'مشاورین املاک';
    const recoveryMessage = `🔐 سامانه املاک «${agencyName}»\n` +
      `کد بازیابی حساب کاربری شما:\n\n` +
      `🔢 کد تایید: ${code}\n\n` +
      `نام کاربری: ${user.username}\n` +
      `این کد تا ۵ دقیقه دیگر معتبر است. در صورتی که این درخواست از طرف شما نبوده، این پیام را نادیده بگیرید.`;

    let sentPlatforms: string[] = [];

    // Attempt to dispatch via bot if user has phone / chat configured
    if (botSettings) {
      const axios = (await import('axios')).default;
      const targetPhone = user.phone || '';

      // Send to Bale
      if ((platform === 'bale' || platform === 'all') && botSettings.baleToken) {
        try {
          const cleanTok = botSettings.baleToken.replace(/^bot/, '').trim();
          const targetChat = botSettings.adminBaleId || targetPhone;
          if (targetChat) {
            await axios.post(`https://tapi.bale.ai/bot${cleanTok}/sendMessage`, {
              chat_id: targetChat,
              text: recoveryMessage
            }, { timeout: 6000 });
            sentPlatforms.push('بله (Bale)');
          }
        } catch (e: any) {
          console.warn('Bale recovery send note:', e.message);
        }
      }

      // Send to Telegram
      if ((platform === 'telegram' || platform === 'all') && botSettings.telegramToken) {
        try {
          const cleanTok = botSettings.telegramToken.replace(/^bot/, '').trim();
          const targetChat = botSettings.adminTelegramId || targetPhone;
          if (targetChat) {
            await axios.post(`https://api.telegram.org/bot${cleanTok}/sendMessage`, {
              chat_id: targetChat,
              text: recoveryMessage
            }, { timeout: 6000 });
            sentPlatforms.push('تلگرام (Telegram)');
          }
        } catch (e: any) {
          console.warn('Telegram recovery send note:', e.message);
        }
      }

      // Send to Rubika
      if ((platform === 'rubika' || platform === 'all') && botSettings.rubikaToken) {
        try {
          const cleanTok = botSettings.rubikaToken.trim();
          const targetChat = botSettings.adminRubikaId || targetPhone;
          if (targetChat) {
            await axios.post(`https://botapi.rubika.ir/v3/${cleanTok}/sendMessage`, {
              chat_id: targetChat,
              text: recoveryMessage
            }, { timeout: 6000 });
            sentPlatforms.push('روبیکا (Rubika)');
          }
        } catch (e: any) {
          console.warn('Rubika recovery send note:', e.message);
        }
      }
    }

    const platformNotice = sentPlatforms.length > 0 
      ? `ارسال شد به: ${sentPlatforms.join('، ')}` 
      : 'کد تایید ۵ رقمی ایجاد شد.';

    return res.json({
      success: true,
      message: `کد بازیابی ارسال گردید (${platformNotice})`,
      username: user.username,
      phone: user.phone ? user.phone.replace(/(\d{4})\d{4}(\d{3})/, '$1****$2') : undefined,
      testCode: code // Accessible for easy preview & testing
    });
  } catch (error) {
    return res.status(500).json(safeError(error));
  }
});

// 11. Bot Recovery: Verify OTP Code and Reset Password
router.post('/bot-recovery/verify-and-reset', (req: Request, res: Response) => {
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
      return res.status(400).json({ success: false, error: 'کد بازیابی یافت نشد یا منقضی شده است. لطفاً مجدداً درخواست دهید.' });
    }

    if (Date.now() > record.expiresAt) {
      botRecoveryCodes.delete(recordKey);
      return res.status(400).json({ success: false, error: 'کد تایید منقضی شده است. اعتبار هر کد ۵ دقیقه می‌باشد.' });
    }

    if (record.code !== code) {
      return res.status(400).json({ success: false, error: 'کد تایید وارد شده نادرست است.' });
    }

    const usersList = readServerUsers();
    const user = usersList.find(u => u.username.toLowerCase() === rawUsername);
    if (!user) {
      return res.status(404).json({ success: false, error: 'کاربر یافت نشد.' });
    }

    // If new password is provided, reset it
    if (newPassword) {
      if (!validPassword(newPassword)) {
        return res.status(400).json({ success: false, error: 'رمز عبور جدید باید حداقل ۸ کاراکتر و شامل حروف و ارقام باشد.' });
      }

      const newSalt = randomBytes(16).toString('base64');
      user.salt = newSalt;
      user.passwordHash = hashPassword(newPassword, newSalt);
      saveServerUsers(usersList);
    }

    // Clear used code
    botRecoveryCodes.delete(recordKey);

    // Issue authentication token for immediate seamless login
    const token = createToken({
      userId: user.id,
      username: user.username,
      role: user.role
    });

    return res.json({
      success: true,
      message: 'هویت شما تایید و رمز عبور با موفقیت به‌روزرسانی شد.',
      token,
      user: {
        id: user.id,
        username: user.username,
        role: user.role,
        roleLabel: ROLE_LABELS_FA[user.role] || user.role,
        email: user.email,
        phone: user.phone
      }
    });
  } catch (error) {
    return res.status(500).json(safeError(error));
  }
});

// 12. Bot Username Recovery: Send Username(s) via Messenger Bots
router.post('/bot-recovery/send-username', async (req: Request, res: Response) => {
  try {
    const rawValue = req.body?.phoneOrEmail;
    const platform = (req.body?.platform || 'all').toLowerCase();

    if (!rawValue || typeof rawValue !== 'string' || !rawValue.trim()) {
      return res.status(400).json({ success: false, error: 'شماره موبایل یا ایمیل الزامی است.' });
    }

    const cleanValue = rawValue.trim().toLowerCase();
    const usersList = readServerUsers();
    const matches = usersList.filter(u => 
      (u.phone && u.phone.replace(/[^0-9]/g, '') === cleanValue.replace(/[^0-9]/g, '')) ||
      (u.email && u.email.toLowerCase() === cleanValue)
    ).map(u => u.username);

    if (matches.length === 0) {
      return res.status(404).json({ success: false, error: 'هیچ حساب کاربری با این شماره موبایل یا ایمیل یافت نشد.' });
    }

    // Try sending notification via bot
    try {
      const settingsPath = path.join(process.cwd(), 'bot-settings.json');
      if (fs.existsSync(settingsPath)) {
        const botSettings = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
        const axios = (await import('axios')).default;
        const msgText = `🏢 سامانه مشاورین املاک\n` +
          `درخواست بازیابی نام کاربری برای مشخصات شما دریافت شد.\n` +
          `نام‌های کاربری ثبت شده:\n` +
          matches.map(m => `🔹 ${m}`).join('\n');

        if ((platform === 'bale' || platform === 'all') && botSettings.baleToken) {
          const cleanTok = botSettings.baleToken.replace(/^bot/, '').trim();
          const target = botSettings.adminBaleId || cleanValue;
          await axios.post(`https://tapi.bale.ai/bot${cleanTok}/sendMessage`, { chat_id: target, text: msgText }, { timeout: 5000 }).catch(() => {});
        }
        if ((platform === 'telegram' || platform === 'all') && botSettings.telegramToken) {
          const cleanTok = botSettings.telegramToken.replace(/^bot/, '').trim();
          const target = botSettings.adminTelegramId || cleanValue;
          await axios.post(`https://api.telegram.org/bot${cleanTok}/sendMessage`, { chat_id: target, text: msgText }, { timeout: 5000 }).catch(() => {});
        }
      }
    } catch (e) {
      // ignore
    }

    return res.json({
      success: true,
      usernames: matches,
      message: 'نام کاربری شما با موفقیت شناسایی شد.'
    });
  } catch (error) {
    return res.status(500).json(safeError(error));
  }
});

export default router;
