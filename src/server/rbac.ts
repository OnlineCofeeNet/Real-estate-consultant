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
  username: string;
  passwordHash: string | null;
  salt: string | null;
  role: UserRole;
  displayName?: string | null;
  avatar?: string | null;
  email?: string | null;
  phone?: string | null;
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
  developer: 'توسعه‌دهنده سیستم',
  admin: 'مدیریت / ادمین',
  user: 'کاربر سیستم',
  manager: 'مدیر آژانس',
  accountant: 'حسابدار',
  agent: 'مشاور املاک',
  read_only: 'فقط مشاهده',
  pending: 'در انتظار تأیید',
};

function mapUserRow(row: any): ServerUserRecord {
  return {
    id: row.id,
    username: row.username,
    displayName: row.displayName,
    avatar: row.avatar || null,
    passwordHash: row.passwordHash,
    salt: row.salt,
    role: (row.role as UserRole) || 'pending',
    email: decryptSensitive(row.email),
    phone: decryptSensitive(row.phone),
    failedLoginAttempts: row.failedLoginAttempts ?? 0,
    lockedUntil: row.lockedUntil ?? null,
  };
}

export async function ensureCoreUsersInDb(): Promise<void> {}

export async function getAllUsersSafe(): Promise<any[]> {
  return [];
}

export async function findUserByUsername(username: string): Promise<ServerUserRecord | null> {
  const normalized = username.trim().toLowerCase();
  const rows = await db.select().from(users).where(eq(users.username, normalized));
  return rows[0] ? mapUserRow(rows[0]) : null;
}

export async function findUserById(userId: number): Promise<ServerUserRecord | null> {
  const rows = await db.select().from(users).where(eq(users.id, userId));
  return rows[0] ? mapUserRow(rows[0]) : null;
}

export async function findUsersByEmailOrPhone(_identifier: string): Promise<ServerUserRecord[]> {
  return [];
}

export function hasPermission(role: UserRole, permission: PermissionKey): boolean {
  if (role === 'developer') return true;
  const allowed = ROLE_PERMISSIONS[role];
  return allowed ? allowed.includes(permission) : false;
}

function base64UrlEncode(str: string): string {
  return Buffer.from(str).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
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
    if (!payload.userId || !payload.username || !payload.role || !payload.exp || Date.now() > payload.exp) {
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

function buildCookieFlags(_res: Response, maxAgeSeconds: number): string {
  return `Path=/; Max-Age=${maxAgeSeconds}; SameSite=Lax; HttpOnly`;
}

export function setCsrfCookie(res: Response, csrfToken: string): string {
  const cookieHeader = `${CSRF_COOKIE_NAME}=${encodeURIComponent(csrfToken)}; Path=/; Max-Age=86400; SameSite=Lax`;
  res.append('Set-Cookie', cookieHeader);
  return csrfToken;
}

export function setAuthCookies(res: Response, authToken: string): string {
  const csrfToken = issueCsrfToken();
  const flags = buildCookieFlags(res, 86400);
  const authCookie = `${AUTH_COOKIE_NAME}=${encodeURIComponent(authToken)}; ${flags}`;
  const csrfCookie = `${CSRF_COOKIE_NAME}=${encodeURIComponent(csrfToken)}; Path=/; Max-Age=86400; SameSite=Lax`;
  res.append('Set-Cookie', authCookie);
  res.append('Set-Cookie', csrfCookie);
  return csrfToken;
}

export function clearAuthCookies(res: Response): void {
  const flags = buildCookieFlags(res, 0);
  res.append('Set-Cookie', `${AUTH_COOKIE_NAME}=; ${flags}`);
  res.append('Set-Cookie', `${CSRF_COOKIE_NAME}=; Path=/; Max-Age=0`);
}

export function csrfProtection(req: Request, res: Response, next: NextFunction) {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS' || req.path.startsWith('/webhook/')) {
    return next();
  }
  const headerToken = req.headers['x-csrf-token'];
  if (typeof headerToken !== 'string' || !verifyCsrfToken(headerToken)) {
    return res.status(403).json({ success: false, error: 'نشست امنیتی نامعتبر است (خطای CSRF).', code: 'CSRF_INVALID' });
  }
  next();
}

export function extractToken(req: Request): string | null {
  const cookieToken = req.cookies?.[AUTH_COOKIE_NAME];
  if (typeof cookieToken === 'string' && cookieToken.trim()) return cookieToken.trim();
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) return authHeader.slice(7).trim();
  return null;
}

export async function authenticateUser(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const token = extractToken(req);
  if (!token) return res.status(401).json({ success: false, error: 'احراز هویت انجام نشده است.', code: 'UNAUTHORIZED' });

  const payload = verifyToken(token);
  if (!payload) return res.status(401).json({ success: false, error: 'توکن نامعتبر است.', code: 'INVALID_TOKEN' });

  try {
    const userRecord = await findUserById(payload.userId);
    if (!userRecord) return res.status(401).json({ success: false, error: 'کاربر یافت نشد.', code: 'UNAUTHORIZED' });

    req.user = {
      id: userRecord.id,
      username: userRecord.username,
      displayName: userRecord.displayName || userRecord.username,
      role: userRecord.role,
      email: userRecord.email || null,
      phone: userRecord.phone || null,
    };
    next();
  } catch (error) {
    return res.status(500).json({ success: false, error: 'خطا در ارزیابی احراز هویت.' });
  }
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) return res.status(401).json({ success: false, error: 'احراز هویت الزامی است.' });
    if (!allowedRoles.includes(req.user.role) && req.user.role !== 'developer') {
      return res.status(403).json({ success: false, error: 'دسترسی غیرمجاز (خطای ۴۰۳).' });
    }
    next();
  };
}

export function requirePermission(permission: PermissionKey) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) return res.status(401).json({ success: false, error: 'احراز هویت الزامی است.' });
    if (!hasPermission(req.user.role, permission)) {
      return res.status(403).json({ success: false, error: 'دسترسی غیرمجاز به مجوز مورد نیاز.' });
    }
    next();
  };
}
