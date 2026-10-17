import type { Request, Response, NextFunction } from 'express';
import { createHmac, pbkdf2Sync, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export type UserRole = 'admin' | 'manager' | 'agent' | 'accountant' | 'read_only' | 'pending';

export type PermissionKey =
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

export interface StoredServerUser {
  id: number;
  username: string;
  passwordHash: string;
  salt: string;
  role: UserRole;
  email?: string;
  phone?: string;
  securityQuestion1?: string;
  securityAnswer1Hash?: string;
  securityQuestion2?: string;
  securityAnswer2Hash?: string;
  createdAt: number;
  lastLoginAt?: number;
}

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
    role: UserRole;
    email?: string | null;
    phone?: string | null;
  };
}

const AUTH_SECRET = process.env.AUTH_SECRET || (process.env.NODE_ENV === 'production' ? '' : 'development-only-insecure-secret-change-before-deploy');
if (!AUTH_SECRET) {
  throw new Error('AUTH_SECRET must be set to a strong random value in production.');
}
const TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const PBKDF2_ITERATIONS = 310_000;
const USERS_STORE_FILE = path.join(process.cwd(), 'users-store.json');

export const ROLE_PERMISSIONS: Record<UserRole, PermissionKey[]> = {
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
    'dashboard'
  ],
  manager: [
    'finance',
    'reports',
    'contracts',
    'properties',
    'customers',
    'correspondence',
    'dashboard'
  ],
  accountant: [
    'finance',
    'reports',
    'contracts',
    'customers',
    'dashboard'
  ],
  agent: [
    'contracts',
    'properties',
    'customers',
    'correspondence',
    'dashboard'
  ],
  read_only: [
    'contracts',
    'properties',
    'customers',
    'dashboard'
  ],
  pending: []
};

export const ROLE_LABELS_FA: Record<UserRole, string> = {
  admin: 'مدیر ارشد سیستم',
  manager: 'مدیر آژانس',
  accountant: 'حسابدار',
  agent: 'مشاور املاک',
  read_only: 'فقط مشاهده',
  pending: 'در انتظار تأیید مدیر'
};

// Users File Store operations (Server-side persistent storage)
export function readServerUsers(): StoredServerUser[] {
  if (!fs.existsSync(USERS_STORE_FILE)) {
    return [];
  }

  try {
    const data = fs.readFileSync(USERS_STORE_FILE, 'utf8');
    const list: unknown = JSON.parse(data);
    if (!Array.isArray(list)) {
      throw new Error('users-store.json must contain a JSON array.');
    }
    return list as StoredServerUser[];
  } catch (error) {
    console.error('Could not read users-store.json:', error);
    // Fail closed: a corrupt store must never trigger default-account creation.
    throw new Error('User store is unavailable; authentication is disabled until it is repaired.');
  }
}
export function saveServerUsers(usersList: StoredServerUser[]): void {
  // Do not report success when persistence failed.
  fs.writeFileSync(USERS_STORE_FILE, JSON.stringify(usersList, null, 2), 'utf8');
}

export function hasPermission(role: UserRole, permission: PermissionKey): boolean {
  if (role === 'admin') return true;
  const allowed = ROLE_PERMISSIONS[role];
  return allowed ? allowed.includes(permission) : false;
}

// Cryptographic token handling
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
    exp: now + TOKEN_TTL_MS
  };

  const payloadString = JSON.stringify(tokenPayload);
  const encodedPayload = base64UrlEncode(payloadString);
  const signature = createHmac('sha256', AUTH_SECRET)
    .update(encodedPayload)
    .digest('base64url');

  return `${encodedPayload}.${signature}`;
}

export function verifyToken(token: string): TokenPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [encodedPayload, signature] = parts;
  const expectedSig = createHmac('sha256', AUTH_SECRET)
    .update(encodedPayload)
    .digest('base64url');

  if (signature.length !== expectedSig.length) return null;
  
  // Compare equal-length byte arrays in constant time.
  const providedSignature = Buffer.from(signature);
  const expectedSignature = Buffer.from(expectedSig);
  if (providedSignature.length !== expectedSignature.length ||
      !timingSafeEqual(providedSignature, expectedSignature)) {
    return null;
  }

  try {
    const jsonStr = base64UrlDecode(encodedPayload);
    const payload = JSON.parse(jsonStr) as TokenPayload;
    const validRoles: UserRole[] = ['admin', 'manager', 'agent', 'accountant', 'read_only', 'pending'];
    if (!Number.isSafeInteger(payload.userId) || payload.userId <= 0 ||
        typeof payload.username !== 'string' || !payload.username ||
        !validRoles.includes(payload.role) ||
        !Number.isFinite(payload.exp) || !Number.isFinite(payload.iat)) {
      return null;
    }
    if (Date.now() > payload.exp) {
      return null; // Expired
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
  if (calculated.length !== expectedHash.length) return false;
  return createHmac('sha256', 'compare').update(calculated).digest('hex') ===
         createHmac('sha256', 'compare').update(expectedHash).digest('hex');
}

export function extractToken(req: Request): string | null {
  const authHeader = req.headers.authorization || req.headers.Authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const customHeader = req.headers['x-auth-token'];
  if (typeof customHeader === 'string') {
    return customHeader.trim();
  }
  return null;
}

// Server-side Authentication Middleware
export function authenticateUser(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const token = extractToken(req);
  if (!token) {
    return res.status(401).json({
      success: false,
      error: 'احراز هویت انجام نشده است. لطفاً ابتدا وارد سامانه شوید.',
      code: 'UNAUTHORIZED'
    });
  }

  const payload = verifyToken(token);
  if (!payload) {
    return res.status(401).json({
      success: false,
      error: 'توکن امنیتی نامعتبر یا منقضی شده است. لطفاً مجدداً وارد شوید.',
      code: 'INVALID_TOKEN'
    });
  }

  try {
    const serverUsers = readServerUsers();
    const userRecord = serverUsers.find(u => u.id === payload.userId && u.username === payload.username);

    // A valid signature is not enough: the account must still exist on the server.
    if (!userRecord) {
      return res.status(401).json({
        success: false,
        error: 'حساب کاربری معتبر نیست یا غیرفعال شده است. لطفاً دوباره وارد شوید.',
        code: 'ACCOUNT_NOT_FOUND'
      });
    }

    const validRoles: UserRole[] = ['admin', 'manager', 'agent', 'accountant', 'read_only', 'pending'];
    if (!validRoles.includes(userRecord.role)) {
      return res.status(403).json({ success: false, error: 'نقش حساب کاربری معتبر نیست.', code: 'INVALID_ROLE' });
    }
    const currentRole = userRecord.role;

    if (currentRole === 'pending') {
      return res.status(403).json({
        success: false,
        error: 'حساب کاربری شما در انتظار تأیید مدیر سیستم است و اجازه دسترسی ندارد.',
        code: 'ACCOUNT_PENDING'
      });
    }

    req.user = {
      id: payload.userId,
      username: payload.username,
      role: currentRole,
      email: userRecord?.email || null,
      phone: userRecord?.phone || null
    };

    next();
  } catch (error) {
    console.error('Authentication verification error:', error);
    return res.status(500).json({ success: false, error: 'خطا در ارزیابی احراز هویت سرور.' });
  }
}

// Server-side Role-Based Guard Middleware
export function requireRole(...allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        error: 'احراز هویت الزامی است.',
        code: 'UNAUTHORIZED'
      });
    }

    if (!allowedRoles.includes(req.user.role)) {
      const roleName = ROLE_LABELS_FA[req.user.role] || req.user.role;
      const allowedNames = allowedRoles.map(r => ROLE_LABELS_FA[r] || r).join(' یا ');
      return res.status(403).json({
        success: false,
        error: `دسترسی غیرمجاز (خطای ۴۰۳): نقش فعلی شما (${roleName}) مجوز دسترسی به این عملیات را ندارد. نقش‌های مجاز: ${allowedNames}.`,
        code: 'FORBIDDEN_ROLE',
        currentRole: req.user.role,
        requiredRoles: allowedRoles
      });
    }

    next();
  };
}

// Server-side Permission Guard Middleware
export function requirePermission(permission: PermissionKey) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        error: 'احراز هویت الزامی است.',
        code: 'UNAUTHORIZED'
      });
    }

    if (!hasPermission(req.user.role, permission)) {
      const roleName = ROLE_LABELS_FA[req.user.role] || req.user.role;
      return res.status(403).json({
        success: false,
        error: `دسترسی به بخش «${permission}» مسدود شد. نقش شما (${roleName}) فاقد مجوز دسترسی به این بخش حساس است.`,
        code: 'FORBIDDEN_PERMISSION',
        permission,
        currentRole: req.user.role
      });
    }

    next();
  };
}
