import type { Request, Response, NextFunction } from 'express';
import { createHmac, randomBytes, pbkdf2Sync, timingSafeEqual } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';
import {
  getAuthSecret,
  encryptSensitive,
  decryptSensitive,
  createBlindIndex,
  signServerData,
  verifyServerData,
} from './crypto.ts';
import { getCleanEnv } from './env.ts';

export type UserRole =
  | 'developer'
  | 'admin'
  | 'user'
  | 'manager'
  | 'agent'
  | 'accountant'
  | 'read_only'
  | 'pending';

export type PermissionKey =
  | 'developer'
  | 'settings'
  | 'hardware'
  | 'users'
  | 'backup'
  | 'finance'
  | 'reports'
  | 'contracts'
  | 'properties'
  | 'customers'
  | 'correspondence'
  | 'dashboard';

export interface ServerUserRecord {
  id: number;
  uid?: string | null;
  username: string;
  passwordHash: string | null;
  salt: string | null;
  role: UserRole;
  displayName?: string | null;
  avatar?: string | null;
  description?: string | null;
  email?: string | null;
  phone?: string | null;
  securityQuestion1?: string | null;
  securityAnswer1Hash?: string | null;
  securityQuestion2?: string | null;
  securityAnswer2Hash?: string | null;
  createdAt: number | null;
  lastLoginAt?: number | null;
  failedLoginAttempts: number;
  lockedUntil?: number | null;
}

export const MAX_FAILED_LOGIN_ATTEMPTS = 5;
export const ACCOUNT_LOCK_DURATION_MS = 15 * 60 * 1000;

export interface TokenPayload {
  userId: number;
  username: string;
  role: UserRole;
  iat: number;
  exp: number;
}

export interface AuthenticatedRequest extends Request {
  user?: {
    id: number;
    username: string;
    displayName?: string | null;
    avatar?: string | null;
    role: UserRole;
    email?: string | null;
    phone?: string | null;
  };
}

export const AUTH_COOKIE_NAME = 'amlak_auth';
export const CSRF_COOKIE_NAME = 'amlak_csrf';

const TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
const PBKDF2_ITERATIONS = 310_000;

export { signServerData, verifyServerData };

export const ROLE_PERMISSIONS: Record<UserRole, PermissionKey[]> = {
  developer: [
    'developer',
    'settings',
    'hardware',
    'users',
    'backup',
    'finance',
    'reports',
    'contracts',
    'properties',
    'customers',
    'correspondence',
    'dashboard',
  ],
  admin: [
    'settings',
    'hardware',
    'users',
    'backup',
    'finance',
    'reports',
    'contracts',
    'properties',
    'customers',
    'correspondence',
    'dashboard',
  ],
  user: ['contracts', 'properties', 'customers', 'correspondence', 'dashboard'],
  manager: ['finance', 'reports', 'contracts', 'properties', 'customers', 'correspondence', 'dashboard'],
  accountant: ['finance', 'reports', 'contracts', 'customers', 'dashboard'],
  agent: ['contracts', 'properties', 'customers', 'correspondence', 'dashboard'],
  read_only: ['contracts', 'properties', 'customers', 'dashboard'],
  pending: [],
};

export const ROLE_LABELS_FA: Record<UserRole, string> = {
  developer: 'توسعه‌دهنده سیستم (Development)',
  admin: 'مدیریت / ادمین (Management/Admin)',
  user: 'کاربر سیستم (User)',
  manager: 'مدیر آژانس',
  accountant: 'حسابدار',
  agent: 'مشاور املاک',
  read_only: 'فقط مشاهده',
  pending: 'در انتظار تأیید مدیر',
};

function mapUserRow(row: typeof users.$inferSelect): ServerUserRecord {
  return {
    id: row.id,
    uid: row.uid,
    username: row.username,
    displayName: row.displayName,
    avatar: row.avatar || null,
    description: row.description,
    passwordHash: row.passwordHash,
    salt: row.salt,
    role: (row.role as UserRole) || 'pending',
    email: decryptSensitive(row.email),
    phone: decryptSensitive(row.phone),
    securityQuestion1: decryptSensitive(row.securityQuestion1),
    securityAnswer1Hash: row.securityAnswer1Hash,
    securityQuestion2: decryptSensitive(row.securityQuestion2),
    securityAnswer2Hash: row.securityAnswer2Hash,
    createdAt: row.createdAt,
    lastLoginAt: row.lastLoginAt,
    failedLoginAttempts: row.failedLoginAttempts ?? 0,
    lockedUntil: row.lockedUntil ?? null,
  };
}

let coreSeedPromise: Promise<void> | null = null;
let coreSeedComplete = false;

export async function ensureCoreUsersInDb(): Promise<void> {
  if (coreSeedComplete) return;
  if (process.env.DISABLE_CORE_SEED === 'true') {
    coreSeedComplete = true;
    return;
  }
  if (coreSeedPromise) return coreSeedPromise;

  coreSeedPromise = (async () => {
    const existingAny = await db.select({ id: users.id }).from(users).limit(1);
    if (existingAny.length > 0 && process.env.SEED_CORE_USERS !== 'true') {
      coreSeedComplete = true;
      return;
    }
    const now = Date.now();
    const coreSeeds: Array<{
      username: string;
      role: UserRole;
      envPass?: string;
      displayName: string;
      description: string;
      email: string;
      phone: string;
    }> = [
      {
        username: 'development',
        role: 'developer',
        envPass: getCleanEnv('DEV_INITIAL_PASSWORD'),
        displayName: 'development',
        description: 'دسترسی کامل سیستم + تعریف کلید API هوش مصنوعی، عیب‌یابی کد و تغییرات نرم‌افزار',
        email: 'dev@amlak.ir',
        phone: '09120000001',
      },
      {
        username: 'management',
        role: 'admin',
        displayName: 'management/admin',
        envPass: getCleanEnv('ADMIN_INITIAL_PASSWORD'),
        description: 'مدیریت آژانس، گزارش‌ها، مالی و حسابداری، تنظیمات، کاربران، فایل‌ها و قراردادها',
        email: 'management@amlak.ir',
        phone: '09120000002',
      },
      {
        username: 'user',
        role: 'user',
        envPass: getCleanEnv('USER_INITIAL_PASSWORD'),
        displayName: 'user',
        description: 'دسترسی عملیاتی به داشبورد، املاک و فایل‌ها، تابلو، مشتریان، قراردادها و مکاتبات',
        email: 'user@amlak.ir',
        phone: '09120000003',
      },
    ];

    for (const seed of coreSeeds) {
      const salt = randomBytes(16).toString('base64');
      const initialPassword = (seed.envPass || '').trim();
      await db
        .insert(users)
        .values({
          username: seed.username,
          displayName: seed.displayName,
          description: seed.description,
          passwordHash: initialPassword ? hashPassword(initialPassword, salt) : '',
          salt: initialPassword ? salt : '',
          role: seed.role,
          email: encryptSensitive(seed.email),
          emailHash: createBlindIndex(seed.email),
          phone: encryptSensitive(seed.phone),
          phoneHash: createBlindIndex(seed.phone),
          securityQuestion1: null,
          securityAnswer1Hash: null,
          securityQuestion2: null,
          securityAnswer2Hash: null,
          createdAt: now,
        })
        .onConflictDoNothing({ target: users.username });
    }
    coreSeedComplete = true;
  })().finally(() => {
    coreSeedPromise = null;
  });

  return coreSeedPromise;
}

export async function getAllUsersSafe(): Promise<
  Array<{
    id: number;
    uid: string | null;
    username: string;
    displayName: string | null;
    avatar: string | null;
    description: string | null;
    role: UserRole;
    roleLabel: string;
    email: string | null;
    phone: string | null;
    needsPasswordSetup: boolean;
    createdAt: number | null;
    lastLoginAt: number | null;
  }>
> {
  await ensureCoreUsersInDb();
  const rows = await db
    .select({
      id: users.id,
      uid: users.uid,
      username: users.username,
      displayName: users.displayName,
      avatar: users.avatar,
      description: users.description,
      role: users.role,
      email: users.email,
      phone: users.phone,
      passwordHash: users.passwordHash,
      createdAt: users.createdAt,
      lastLoginAt: users.lastLoginAt,
    })
    .from(users);

  return rows.map((row) => {
    const role = (row.role as UserRole) || 'pending';
    return {
      id: row.id,
      uid: row.uid,
      username: row.username,
      displayName: row.displayName,
      avatar: row.avatar || null,
      description: row.description,
      role,
      roleLabel: ROLE_LABELS_FA[role] || role,
      email: decryptSensitive(row.email),
      phone: decryptSensitive(row.phone),
      needsPasswordSetup: !row.passwordHash,
      createdAt: row.createdAt,
      lastLoginAt: row.lastLoginAt,
    };
  });
}

export async function findUserByUsername(username: string): Promise<ServerUserRecord | null> {
  await ensureCoreUsersInDb();
  const normalized = username.trim().toLowerCase();
  const rows = await db.select().from(users).where(eq(users.username, normalized));
  return rows[0] ? mapUserRow(rows[0]) : null;
}

export async function findUserById(userId: number): Promise<ServerUserRecord | null> {
  await ensureCoreUsersInDb();
  const rows = await db.select().from(users).where(eq(users.id, userId));
  return rows[0] ? mapUserRow(rows[0]) : null;
}

export async function findUsersByEmailOrPhone(identifier: string): Promise<ServerUserRecord[]> {
  await ensureCoreUsersInDb();
  const clean = identifier.trim().toLowerCase();
  const digits = clean.replace(/[^0-9]/g, '');

  const emailIdx = createBlindIndex(clean);
  const phoneIdx = createBlindIndex(clean);
  const digitIdx = digits ? createBlindIndex(digits) : null;

  const all = await db.select().from(users);
  return all
    .filter((u) => {
      if (emailIdx && u.emailHash === emailIdx) return true;
      if (phoneIdx && u.phoneHash === phoneIdx) return true;
      if (digitIdx && u.phoneHash === digitIdx) return true;
      const decEmail = decryptSensitive(u.email)?.toLowerCase();
      const decPhone = decryptSensitive(u.phone)?.replace(/[^0-9]/g, '');
      return (decEmail && decEmail === clean) || (digits && decPhone && decPhone === digits);
    })
    .map(mapUserRow);
}

export function hasPermission(role: UserRole, permission: PermissionKey): boolean {
  if (role === 'developer') return true;
  const allowed = ROLE_PERMISSIONS[role];
  return allowed ? allowed.includes(permission) : false;
}

function base64UrlEncode(str: string): string {
  return Buffer.from(str)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(str: string): string {
  let base64 = str.replace(/-/g, '+').replace(/_/g, '/');
  while (base64.length % 4) {
    base64 += '=';
  }
  return Buffer.from(base64, 'base64').toString('utf8');
}

export function createToken(payload: { userId: number; username: string; role: UserRole }): string {
  const now = Date.now();
  const tokenPayload: TokenPayload = {
    userId: payload.userId,
    username: payload.username.trim().toLowerCase(),
    role: payload.role,
    iat: now,
    exp: now + TOKEN_TTL_MS,
  };

  const encodedPayload = base64UrlEncode(JSON.stringify(tokenPayload));
  const signature = createHmac('sha256', getAuthSecret()).update(encodedPayload).digest('base64url');
  return `${encodedPayload}.${signature}`;
}

export function verifyToken(token: string): TokenPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [encodedPayload, signature] = parts;
  const expectedSig = createHmac('sha256', getAuthSecret()).update(encodedPayload).digest('base64url');

  const sigBuf = Buffer.from(signature, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const payload = JSON.parse(base64UrlDecode(encodedPayload)) as TokenPayload;
    if (!payload.userId || !payload.username || !payload.role || !payload.exp) {
      return null;
    }
    if (Date.now() > payload.exp) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function hashPassword(password: string, salt: string): string {
  return pbkdf2Sync(password, Buffer.from(salt, 'base64'), PBKDF2_ITERATIONS, 32, 'sha256').toString('base64');
}

export function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  const calculated = hashPassword(password, salt);
  const a = Buffer.from(calculated, 'utf8');
  const b = Buffer.from(expectedHash, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

// CSRF token helpers
export function issueCsrfToken(): string {
  const nonce = randomBytes(24).toString('base64url');
  const sig = signServerData(`csrf:${nonce}`);
  return `${nonce}.${sig}`;
}

export function verifyCsrfToken(token: unknown): boolean {
  if (typeof token !== 'string' || !token.includes('.')) return false;
  const [nonce, sig] = token.split('.');
  if (!nonce || !sig) return false;
  return verifyServerData(`csrf:${nonce}`, sig);
}

function buildCookieFlags(res: Response, maxAgeSeconds: number): string {
  const req = res.req;
  const proto = String(req?.headers?.['x-forwarded-proto'] || '').toLowerCase();
  const host = String(req?.headers?.['x-forwarded-host'] || req?.headers?.host || '').toLowerCase();
  const isLocalHttp =
    !req?.secure &&
    !proto.includes('https') &&
    (host.startsWith('localhost') || host.startsWith('127.0.0.1') || host.startsWith('0.0.0.0'));

  if (isLocalHttp) {
    return `Path=/; Max-Age=${maxAgeSeconds}; SameSite=Lax`;
  }
  return `Path=/; Max-Age=${maxAgeSeconds}; SameSite=None; Secure; Partitioned`;
}

export function setCsrfCookie(res: Response, csrfToken: string): string {
  const cookieHeader = `${CSRF_COOKIE_NAME}=${encodeURIComponent(csrfToken)}; ${buildCookieFlags(res, 86400)}`;
  res.append('Set-Cookie', cookieHeader);
  return csrfToken;
}

export function setAuthCookies(res: Response, authToken: string): string {
  const csrfToken = issueCsrfToken();
  const flags = buildCookieFlags(res, 86400);
  const authCookie = `${AUTH_COOKIE_NAME}=${encodeURIComponent(authToken)}; HttpOnly; ${flags}`;
  const csrfCookie = `${CSRF_COOKIE_NAME}=${encodeURIComponent(csrfToken)}; ${flags}`;
  res.append('Set-Cookie', authCookie);
  res.append('Set-Cookie', csrfCookie);
  return csrfToken;
}

export function clearAuthCookies(res: Response): void {
  const flags = buildCookieFlags(res, 0);
  res.append('Set-Cookie', `${AUTH_COOKIE_NAME}=; HttpOnly; ${flags}`);
  res.append('Set-Cookie', `${CSRF_COOKIE_NAME}=; ${flags}`);
}

function isAllowedOriginHeader(req: Request, rawOrigin: string): boolean {
  try {
    const parsed = new URL(rawOrigin);
    const reqHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
    if (reqHost && parsed.host === reqHost) return true;
    const configured = (getCleanEnv('ALLOWED_ORIGIN') || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    return configured.includes(rawOrigin) || configured.includes(parsed.origin);
  } catch {
    return false;
  }
}

export function csrfProtection(req: Request, res: Response, next: NextFunction) {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return next();
  }

  // Telegram/Bale webhooks come from external servers with bot secret path token
  if (req.path.startsWith('/webhook/')) {
    return next();
  }

  const origin = req.headers.origin;
  if (typeof origin === 'string' && origin.trim() && !isAllowedOriginHeader(req, origin.trim())) {
    return res.status(403).json({
      success: false,
      error: 'درخواست نامعتبر (مبدا غیرمجاز).',
      code: 'CSRF_ORIGIN_MISMATCH',
    });
  }

  const headerToken = req.headers['x-csrf-token'];
  const cookieToken = req.cookies?.[CSRF_COOKIE_NAME];

  if (typeof headerToken !== 'string' || !verifyCsrfToken(headerToken)) {
    return res.status(403).json({
      success: false,
      error: 'نشست امنیتی نامعتبر است (خطای CSRF). لطفاً صفحه را بازآوری کنید.',
      code: 'CSRF_INVALID',
    });
  }

  if (typeof cookieToken === 'string' && cookieToken.length > 0) {
    const a = Buffer.from(headerToken, 'utf8');
    const b = Buffer.from(cookieToken, 'utf8');
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      return res.status(403).json({
        success: false,
        error: 'عدم تطابق توکن امنیتی CSRF.',
        code: 'CSRF_MISMATCH',
      });
    }
  }

  next();
}

export function extractToken(req: Request): string | null {
  const cookieToken = req.cookies?.[AUTH_COOKIE_NAME];
  if (typeof cookieToken === 'string' && cookieToken.trim()) {
    return cookieToken.trim();
  }

  const authHeader = req.headers.authorization || req.headers.Authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const customHeader = req.headers['x-auth-token'];
  if (typeof customHeader === 'string' && customHeader.trim()) {
    return customHeader.trim();
  }
  return null;
}

export async function authenticateUser(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const token = extractToken(req);
  if (!token) {
    return res.status(401).json({
      success: false,
      error: 'احراز هویت انجام نشده است. لطفاً ابتدا وارد سامانه شوید.',
      code: 'UNAUTHORIZED',
    });
  }

  const payload = verifyToken(token);
  if (!payload) {
    return res.status(401).json({
      success: false,
      error: 'توکن امنیتی نامعتبر یا منقضی شده است. لطفاً مجدداً وارد شوید.',
      code: 'INVALID_TOKEN',
    });
  }

  try {
    const userRecord = await findUserById(payload.userId);
    if (!userRecord) {
      return res.status(401).json({
        success: false,
        error: 'حساب کاربری یافت نشد. لطفاً مجدداً وارد شوید.',
        code: 'UNAUTHORIZED',
      });
    }

    const currentRole = userRecord.role || payload.role;
    if (currentRole === 'pending') {
      return res.status(403).json({
        success: false,
        error: 'حساب کاربری شما در انتظار تأیید مدیر سیستم است و اجازه دسترسی ندارد.',
        code: 'ACCOUNT_PENDING',
      });
    }

    req.user = {
      id: userRecord.id,
      username: userRecord.username,
      displayName: userRecord.displayName || userRecord.username,
      avatar: userRecord.avatar || null,
      role: currentRole,
      email: userRecord.email || null,
      phone: userRecord.phone || null,
    };

    next();
  } catch (error) {
    console.error('Authentication verification error:', error);
    return res.status(500).json({ success: false, error: 'خطا در ارزیابی احراز هویت سرور.' });
  }
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        error: 'احراز هویت الزامی است.',
        code: 'UNAUTHORIZED',
      });
    }

    if (!allowedRoles.includes(req.user.role) && req.user.role !== 'developer') {
      const roleName = ROLE_LABELS_FA[req.user.role] || req.user.role;
      const allowedNames = allowedRoles.map((r) => ROLE_LABELS_FA[r] || r).join(' یا ');
      return res.status(403).json({
        success: false,
        error: `دسترسی غیرمجاز (خطای ۴۰۳): نقش فعلی شما (${roleName}) مجوز دسترسی به این عملیات را ندارد. نقش‌های مجاز: ${allowedNames}.`,
        code: 'FORBIDDEN_ROLE',
        currentRole: req.user.role,
        requiredRoles: allowedRoles,
      });
    }

    next();
  };
}

export function requirePermission(permission: PermissionKey) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        error: 'احراز هویت الزامی است.',
        code: 'UNAUTHORIZED',
      });
    }

    if (!hasPermission(req.user.role, permission)) {
      const roleName = ROLE_LABELS_FA[req.user.role] || req.user.role;
      return res.status(403).json({
        success: false,
        error: `دسترسی به بخش «${permission}» مسدود شد. نقش شما (${roleName}) فاقد مجوز دسترسی به این بخش حساس است.`,
        code: 'FORBIDDEN_PERMISSION',
        permission,
        currentRole: req.user.role,
      });
    }

    next();
  };
}
