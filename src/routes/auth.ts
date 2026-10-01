import { Router, type Request, type Response } from 'express';
import { randomBytes } from 'node:crypto';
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

    if (!user || !user.passwordHash || !user.salt) {
      return res.status(401).json({ success: false, error: 'نام کاربری یا رمز عبور اشتباه است.' });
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

  const validRoles: UserRole[] = ['admin', 'manager', 'agent', 'accountant', 'read_only', 'pending'];
  if (!validRoles.includes(newRole)) {
    return res.status(400).json({ success: false, error: 'نقش کاربری نامعتبر است.' });
  }

  try {
    const usersList = readServerUsers();
    const targetUser = usersList.find(u => u.id === targetId);
    if (!targetUser) {
      return res.status(404).json({ success: false, error: 'کاربر مورد نظر یافت نشد.' });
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

export default router;
