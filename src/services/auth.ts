import axios from 'axios';
import { db } from '../db/db';
import type { AuthUser, UserRole } from '../types';

const SESSION_KEY = 'real-estate-auth-session';
const TOKEN_KEY = 'real-estate-auth-token';
const ATTEMPTS_KEY = 'real-estate-auth-attempts';
const ITERATIONS = 310_000;
const SESSION_MAX_AGE_MS = 24 * 60 * 60 * 1000; // 24 hours
const SESSION_IDLE_TIMEOUT_MS = 60 * 60 * 1000; // 60 minutes
const MAX_ATTEMPTS = 5;
const ATTEMPT_WINDOW_MS = 60 * 1000;

export type StoredSession = {
  userId: number;
  username: string;
  displayName?: string;
  role: UserRole;
  roleLabel?: string;
  createdAt: number;
  lastActivityAt: number;
  token?: string;
};

export type AppPermission =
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

export interface SelectableUser {
  id: number;
  username: string;
  displayName: string;
  role: UserRole;
  roleLabel: string;
  description: string;
  permissions: AppPermission[];
}

// Configure Axios default interceptor to attach Bearer token to all outgoing server requests
axios.interceptors.request.use((config) => {
  const token = getAuthToken();
  if (token && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
}, (error) => Promise.reject(error));

export function formatAuthError(err: unknown, fallback = 'خطایی در پردازش اطلاعات رخ داد'): string {
  if (!err) return fallback;

  if (typeof err === 'string') {
    const trimmed = err.trim();
    if (!trimmed || trimmed === '[object Object]' || trimmed === 'null' || trimmed === 'undefined') {
      return fallback;
    }
    return trimmed;
  }

  if (typeof err === 'object') {
    const obj = err as any;
    const resData = obj.response?.data;

    if (typeof resData === 'string' && resData.trim() && !resData.startsWith('<') && resData !== '[object Object]') {
      return resData.trim();
    }

    if (resData && typeof resData === 'object') {
      if (typeof resData.error === 'string' && resData.error && resData.error !== '[object Object]') {
        return resData.error.trim();
      }
      if (typeof resData.message === 'string' && resData.message && resData.message !== '[object Object]') {
        return resData.message.trim();
      }
      if (resData.error && typeof resData.error === 'object') {
        if (typeof resData.error.message === 'string' && resData.error.message && resData.error.message !== '[object Object]') {
          return resData.error.message.trim();
        }
      }
      if (typeof resData.detail === 'string' && resData.detail) return resData.detail.trim();
      if (typeof resData.details === 'string' && resData.details) return resData.details.trim();
    }

    if (typeof obj.error === 'string' && obj.error && obj.error !== '[object Object]') {
      return obj.error.trim();
    }
    if (obj.error && typeof obj.error === 'object' && typeof obj.error.message === 'string' && obj.error.message !== '[object Object]') {
      return obj.error.message.trim();
    }
    if (typeof obj.message === 'string' && obj.message && obj.message !== '[object Object]') {
      if (obj.message.includes('Network Error')) {
        return 'خطا در برقراری ارتباط با سرور. لطفاً اتصال اینترنت خود را بررسی فرمایید.';
      }
      if (obj.message.includes('401')) {
        return 'نام کاربری یا رمز عبور اشتباه است.';
      }
      if (obj.message.includes('403')) {
        return 'دسترسی غیرمجاز یا حساب در انتظار تأیید است.';
      }
      return obj.message.trim();
    }
    if (obj.message && typeof obj.message === 'object' && typeof obj.message.message === 'string') {
      return obj.message.message.trim();
    }
  }

  return fallback;
}

export function getAuthToken(): string | null {
  try {
    return sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY) || null;
  } catch {
    return null;
  }
}

export function setAuthToken(token: string): void {
  try {
    sessionStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(TOKEN_KEY, token);
  } catch {}
}

export function clearAuthToken(): void {
  try {
    sessionStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(TOKEN_KEY);
  } catch {}
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  bytes.forEach((b) => { binary += String.fromCharCode(b); });
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array {
  const binary = atob(value);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

export function randomSalt(): string {
  return toBase64(crypto.getRandomValues(new Uint8Array(16)));
}

export async function derivePasswordHash(password: string, salt: string): Promise<string> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: fromBase64(salt), iterations: ITERATIONS, hash: 'SHA-256' },
    keyMaterial,
    256,
  );
  return toBase64(new Uint8Array(bits));
}

export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i += 1) result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return result === 0;
}

type AttemptState = { count: number; firstAttemptAt: number };

function readAttempts(): AttemptState {
  try {
    const raw = sessionStorage.getItem(ATTEMPTS_KEY);
    if (!raw) return { count: 0, firstAttemptAt: Date.now() };
    const state = JSON.parse(raw) as AttemptState;
    if (Date.now() - state.firstAttemptAt >= ATTEMPT_WINDOW_MS) return { count: 0, firstAttemptAt: Date.now() };
    return state;
  } catch {
    return { count: 0, firstAttemptAt: Date.now() };
  }
}

function recordFailedAttempt(): void {
  const state = readAttempts();
  sessionStorage.setItem(ATTEMPTS_KEY, JSON.stringify({ count: state.count + 1, firstAttemptAt: state.firstAttemptAt }));
}

function assertLoginNotThrottled(): void {
  const state = readAttempts();
  if (state.count >= MAX_ATTEMPTS && Date.now() - state.firstAttemptAt < ATTEMPT_WINDOW_MS) {
    const seconds = Math.ceil((ATTEMPT_WINDOW_MS - (Date.now() - state.firstAttemptAt)) / 1000);
    throw new Error(`تعداد تلاش‌های ناموفق بیش از حد است. لطفاً ${seconds} ثانیه بعد دوباره تلاش نمایید.`);
  }
}

function clearFailedAttempts(): void {
  sessionStorage.removeItem(ATTEMPTS_KEY);
}

export function isValidPassword(password: string): boolean {
  return typeof password === 'string' && password.length >= 8 && /[A-Za-z]/.test(password) && /\d/.test(password);
}

async function writeAuthAudit(description: string, entityId?: string): Promise<void> {
  try {
    await db.auditLogs.add({
      action: 'login',
      entity: 'system',
      entityId,
      description,
      createdAt: Date.now(),
    });
  } catch {}
}

export function hasActiveSession(): boolean {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY) || localStorage.getItem(SESSION_KEY);
    if (!raw) return false;
    const session = JSON.parse(raw) as StoredSession;
    const now = Date.now();
    const expired = !session.createdAt || !session.lastActivityAt ||
      now - session.createdAt > SESSION_MAX_AGE_MS ||
      now - session.lastActivityAt > SESSION_IDLE_TIMEOUT_MS;
    if (expired) {
      clearSession();
      return false;
    }
    return Boolean(session.userId && session.username && session.role);
  } catch {
    clearSession();
    return false;
  }
}

export function getSession(): StoredSession | null {
  if (!hasActiveSession()) return null;
  try {
    const raw = sessionStorage.getItem(SESSION_KEY) || localStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as StoredSession) : null;
  } catch {
    return null;
  }
}

export function touchSession(): boolean {
  const session = getSession();
  if (!session) return false;
  session.lastActivityAt = Date.now();
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  return true;
}

export function clearSession(): void {
  const session = getSession();
  sessionStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(SESSION_KEY);
  clearAuthToken();
  clearFailedAttempts();
  if (session) void writeAuthAudit(`خروج کاربر ${session.username}`, String(session.userId));
}

// Check count of accounts from server (fallback to Dexie if offline)
export async function accountCount(): Promise<number> {
  try {
    const { data } = await axios.get('/api/auth/users-count', { timeout: 3000 });
    if (typeof data?.count === 'number') {
      return data.count;
    }
  } catch {}
  return db.users.count();
}

// 1. Initial Setup: Create first administrator on Server
export async function createFirstAdmin(username: string, password: string): Promise<StoredSession> {
  const normalizedUsername = username.trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,40}$/.test(normalizedUsername)) {
    throw new Error('نام کاربری باید ۳ تا ۴۰ کاراکتر و فقط شامل حروف انگلیسی، عدد، نقطه، خط تیره یا زیرخط باشد.');
  }
  if (!isValidPassword(password)) {
    throw new Error('رمز عبور باید حداقل ۸ کاراکتر و شامل حداقل یک حرف و یک عدد باشد.');
  }

  try {
    const { data } = await axios.post('/api/auth/first-admin', {
      username: normalizedUsername,
      password
    });

    if (!data.success || !data.token) {
      throw new Error(data.error || 'خطا در ثبت کاربر مدیر در سرور.');
    }

    setAuthToken(data.token);
    const session = establishSession({
      id: data.user.id,
      username: data.user.username,
      role: 'admin',
      roleLabel: data.user.roleLabel,
      token: data.token
    });

    // Also mirror into local Dexie for offline lookup
    try {
      await db.users.add({
        id: data.user.id,
        username: data.user.username,
        role: 'admin',
        passwordHash: '',
        salt: '',
        createdAt: Date.now()
      });
    } catch {}

    await writeAuthAudit(`ایجاد حساب مدیر اولیه: ${normalizedUsername}`, String(data.user.id));
    return session;
  } catch (err: any) {
    const msg = formatAuthError(err, 'خطا در ایجاد حساب مدیر در سرور.');
    throw new Error(msg);
  }
}

// 2. User Login with Server-Side Verification
export async function login(username: string, password: string): Promise<StoredSession> {
  assertLoginNotThrottled();
  const normalizedUsername = username.trim().toLowerCase();

  try {
    const response = await axios.post('/api/auth/login', {
      username: normalizedUsername,
      password
    });

    const data = response.data;
    if (!data.success || !data.token) {
      recordFailedAttempt();
      await writeAuthAudit(`ورود ناموفق برای نام کاربری: ${normalizedUsername}`);
      throw new Error(data.error || 'نام کاربری یا رمز عبور اشتباه است.');
    }

    clearFailedAttempts();
    setAuthToken(data.token);

    const session = establishSession({
      id: data.user.id,
      username: data.user.username,
      role: data.user.role,
      roleLabel: data.user.roleLabel,
      token: data.token
    });

    // Mirror to Dexie for offline responsiveness
    try {
      const existing = await db.users.where('username').equals(normalizedUsername).first();
      if (existing) {
        await db.users.update(existing.id!, { lastLoginAt: Date.now(), role: data.user.role });
      } else {
        await db.users.add({
          id: data.user.id,
          username: data.user.username,
          role: data.user.role,
          passwordHash: '',
          salt: '',
          lastLoginAt: Date.now(),
          createdAt: Date.now()
        });
      }
    } catch {}

    await writeAuthAudit(`ورود موفق کاربر: ${data.user.username}`, String(data.user.id));
    return session;
  } catch (err: any) {
    recordFailedAttempt();
    const msg = formatAuthError(err, 'نام کاربری یا رمز عبور اشتباه است.');
    throw new Error(msg);
  }
}

function establishSession(user: { id: number; username: string; displayName?: string; role: UserRole; roleLabel?: string; token?: string }): StoredSession {
  const now = Date.now();
  const session: StoredSession = {
    userId: user.id,
    username: user.username,
    displayName: user.displayName || user.username,
    role: user.role,
    roleLabel: user.roleLabel,
    token: user.token,
    createdAt: now,
    lastActivityAt: now,
  };
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  return session;
}

export async function fetchAvailableUsers(): Promise<{ authEnabled: boolean; users: SelectableUser[] }> {
  try {
    const { data } = await axios.get('/api/auth/available-users', { timeout: 5000 });
    if (data?.success && Array.isArray(data.users)) {
      return { authEnabled: Boolean(data.authEnabled), users: data.users };
    }
  } catch {}

  return {
    authEnabled: false,
    users: [
      {
        id: 1,
        username: 'development',
        displayName: 'development',
        role: 'developer',
        roleLabel: 'توسعه‌دهنده سیستم (Development)',
        description: 'دسترسی کامل سیستم + تعریف کلید API هوش مصنوعی، عیب‌یابی کد و تغییرات نرم‌افزار',
        permissions: ['developer', 'settings', 'hardware', 'users', 'backup', 'finance', 'reports', 'contracts', 'properties', 'customers', 'correspondence', 'dashboard']
      },
      {
        id: 2,
        username: 'management',
        displayName: 'management/admin',
        role: 'admin',
        roleLabel: 'مدیریت / ادمین (Management/Admin)',
        description: 'مدیریت آژانس، گزارش‌ها، مالی و حسابداری، تنظیمات، کاربران، فایل‌ها و قراردادها',
        permissions: ['settings', 'hardware', 'users', 'backup', 'finance', 'reports', 'contracts', 'properties', 'customers', 'correspondence', 'dashboard']
      },
      {
        id: 3,
        username: 'user',
        displayName: 'user',
        role: 'user',
        roleLabel: 'کاربر سیستم (User)',
        description: 'دسترسی عملیاتی به داشبورد، املاک و فایل‌ها، تابلو، مشتریان، قراردادها و مکاتبات',
        permissions: ['dashboard', 'properties', 'customers', 'contracts', 'correspondence']
      }
    ]
  };
}

export async function loginWithUserSelection(username: string): Promise<StoredSession> {
  const normalizedUsername = username.trim().toLowerCase();
  try {
    const { data } = await axios.post('/api/auth/select-user', {
      username: normalizedUsername
    });
    if (!data.success || !data.token) {
      throw new Error(data.error || 'خطا در ورود با کاربر انتخاب‌شده.');
    }

    clearFailedAttempts();
    setAuthToken(data.token);

    const session = establishSession({
      id: data.user.id,
      username: data.user.username,
      displayName: data.user.displayName || data.user.username,
      role: data.user.role,
      roleLabel: data.user.roleLabel,
      token: data.token
    });

    await writeAuthAudit(`ورود بدون رمز با انتخاب کاربر: ${data.user.displayName || data.user.username}`, String(data.user.id));
    return session;
  } catch (err: any) {
    throw new Error(formatAuthError(err, 'ورود با کاربر انتخاب‌شده انجام نشد.'));
  }
}

export async function claimInitialPassword(username: string, password: string): Promise<StoredSession> {
  const normalizedUsername = username.trim().toLowerCase();
  if (!isValidPassword(password)) {
    throw new Error('رمز عبور باید حداقل ۸ کاراکتر و شامل حروف و ارقام باشد.');
  }
  const { data } = await axios.post('/api/auth/claim-password', {
    username: normalizedUsername,
    password
  });
  if (!data?.success || !data?.token) {
    throw new Error(data?.error || 'خطا در ثبت رمز عبور اولیه.');
  }
  clearFailedAttempts();
  setAuthToken(data.token);
  const session = establishSession({
    id: data.user.id,
    username: data.user.username,
    displayName: data.user.displayName || data.user.username,
    role: data.user.role,
    roleLabel: data.user.roleLabel,
    token: data.token
  });
  await writeAuthAudit(`تنظیم رمز عبور اولیه و ورود: ${data.user.username}`, String(data.user.id));
  return session;
}

export function establishDirectAccessSession(): StoredSession {
  const session = establishSession({
    id: 2,
    username: 'management',
    displayName: 'management/admin',
    role: 'admin',
    roleLabel: 'مدیریت / ادمین',
  });
  return session;
}

export async function loginWithPattern(patternCode: string): Promise<StoredSession> {
  const settings = await db.settings.get(1);
  if (!settings?.patternLockCode) {
    throw new Error('الگوی ورود تنظیم نشده است.');
  }
  if (settings.patternLockCode !== patternCode) {
    throw new Error('الگوی رسم‌شده صحیح نمی‌باشد.');
  }
  clearFailedAttempts();
  const session = establishSession({
    id: 2,
    username: 'management',
    displayName: 'management/admin (الگو)',
    role: 'admin',
    roleLabel: 'مدیریت / ادمین',
  });
  await writeAuthAudit('ورود موفقیت‌آمیز از طریق الگوی تصویری (Pattern Lock)');
  return session;
}

export async function loginWithBiometric(): Promise<StoredSession> {
  const settings = await db.settings.get(1);
  if (!settings?.biometricLoginEnabled) {
    throw new Error('ورود با اثر انگشت در تنظیمات فعال نیست.');
  }
  clearFailedAttempts();
  const session = establishSession({
    id: 2,
    username: 'management',
    displayName: 'management/admin (اثر انگشت)',
    role: 'admin',
    roleLabel: 'مدیریت / ادمین',
  });
  await writeAuthAudit('ورود موفقیت‌آمیز از طریق اثر انگشت (Biometric)');
  return session;
}

// 3. Server-Side Access Control Verification
// Checks if current authenticated session is authorized on the SERVER for a given module/permission
export async function verifyServerAccess(permission: AppPermission): Promise<{ allowed: boolean; role: UserRole; error?: string }> {
  const session = getSession();
  const token = getAuthToken();
  if (!token) {
    if (session && canAccess(session.role, permission)) {
      return { allowed: true, role: session.role };
    }
    return { allowed: false, role: session?.role || 'pending', error: 'توکن احراز هویت وجود ندارد. لطفاً کاربر را مجدداً انتخاب کنید.' };
  }

  try {
    const { data } = await axios.post('/api/auth/verify-access', {
      permission
    }, {
      headers: { Authorization: `Bearer ${token}` }
    });

    if (data.allowed) {
      if (session && session.role !== data.role) {
        session.role = data.role;
        sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
        localStorage.setItem(SESSION_KEY, JSON.stringify(session));
      }
      return { allowed: true, role: data.role };
    } else {
      return { allowed: false, role: data.role, error: data.error };
    }
  } catch (err: any) {
    if (err.response?.status === 401) {
      clearSession();
      return { allowed: false, role: 'pending', error: 'جلسه کاری شما منقضی شده است. لطفاً مجدداً وارد شوید.' };
    }
    if (err.response?.status === 403) {
      const serverRole = err.response?.data?.role || 'agent';
      return { 
        allowed: false, 
        role: serverRole, 
        error: err.response?.data?.error || 'شما مجوز دسترسی به این ماژول را ندارید.' 
      };
    }
    // Network / offline fallback: check locally
    const session = getSession();
    if (session && canAccess(session.role, permission)) {
      return { allowed: true, role: session.role };
    }
    return { allowed: false, role: session?.role || 'pending', error: 'عدم دسترسی به سرور جهت تأیید هویت.' };
  }
}

// 4. Verify Active Session with Server Identity Endpoint
export async function verifyServerSession(): Promise<StoredSession | null> {
  const token = getAuthToken();
  if (!token) {
    clearSession();
    return null;
  }

  try {
    const { data } = await axios.get('/api/auth/me', {
      headers: { Authorization: `Bearer ${token}` }
    });

    if (data.authenticated && data.user) {
      const session = establishSession({
        id: data.user.id,
        username: data.user.username,
        role: data.user.role,
        roleLabel: data.user.roleLabel,
        token
      });
      return session;
    }
    clearSession();
    return null;
  } catch (err: any) {
    if (err.response?.status === 401 || err.response?.status === 403) {
      clearSession();
      return null;
    }
    // Return cached session if offline
    return getSession();
  }
}

// Client-side quick RBAC check (used for UI elements, verified by server on route / action)
export function canAccess(
  role: UserRole,
  permission: AppPermission
): boolean {
  if (role === 'developer') return true;
  if (role === 'pending') return false;
  if (permission === 'developer') return false;
  if (role === 'admin') return true;

  if (role === 'user') {
    return ['dashboard', 'properties', 'customers', 'contracts', 'correspondence'].includes(permission);
  }

  switch (permission) {
    case 'settings':
    case 'hardware':
    case 'backup':
    case 'users':
      return false; // Strictly developer/admin only

    case 'finance':
      return role === 'manager' || role === 'accountant';

    case 'reports':
      return role === 'manager' || role === 'accountant';

    case 'correspondence':
      return role === 'manager' || role === 'agent';

    case 'contracts':
    case 'customers':
    case 'properties':
    case 'dashboard':
      return true;

    default:
      return false;
  }
}

export async function registerUser(
  username: string, 
  password: string, 
  email: string, 
  phone: string, 
  q1: string, 
  a1: string, 
  q2: string, 
  a2: string
): Promise<void> {
  const normalizedUsername = username.trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,40}$/.test(normalizedUsername)) throw new Error('نام کاربری نامعتبر است.');
  if (!isValidPassword(password)) throw new Error('رمز عبور ضعیف است.');

  try {
    const { data } = await axios.post('/api/auth/register', {
      username: normalizedUsername,
      password,
      email,
      phone,
      q1,
      a1,
      q2,
      a2
    });

    if (!data.success) {
      throw new Error(data.error || 'خطا در ثبت‌نام.');
    }
  } catch (err: any) {
    throw new Error(formatAuthError(err, 'خطا در ثبت‌نام کاربر.'));
  }
}

export async function getUserSecurityQuestions(username: string) {
  const normalizedUsername = username.trim().toLowerCase();
  try {
    const { data } = await axios.get(`/api/auth/security-questions/${normalizedUsername}`);
    if (data.success && data.q1 && data.q2) {
      return { q1: data.q1, q2: data.q2 };
    }
    throw new Error(data.error || 'سوالات امنیتی یافت نشد.');
  } catch (err: any) {
    throw new Error(formatAuthError(err, 'نام کاربری یافت نشد.'));
  }
}

export async function recoverPassword(username: string, a1: string, a2: string, newPassword: string): Promise<void> {
  const normalizedUsername = username.trim().toLowerCase();
  if (!isValidPassword(newPassword)) throw new Error('رمز عبور جدید ضعیف است.');

  try {
    const { data } = await axios.post('/api/auth/recover-password', {
      username: normalizedUsername,
      a1,
      a2,
      newPassword
    });

    if (!data.success) {
      throw new Error(data.error || 'پاسخ سؤالات امنیتی نادرست است.');
    }
  } catch (err: any) {
    throw new Error(formatAuthError(err, 'خطا در بازیابی رمز عبور.'));
  }
}

export async function recoverUsername(emailOrPhone: string): Promise<string[]> {
  try {
    const { data } = await axios.post('/api/auth/recover-username', { emailOrPhone });
    if (data.success && Array.isArray(data.usernames)) {
      return data.usernames;
    }
    throw new Error(data.error || 'حسابی با این مشخصات یافت نشد.');
  } catch (err: any) {
    throw new Error(formatAuthError(err, 'حسابی با این مشخصات یافت نشد.'));
  }
}

// Admin-only Server RBAC: Fetch all users
export async function fetchServerUsers(): Promise<any[]> {
  const { data } = await axios.get('/api/auth/users');
  return data.users || [];
}

// Admin-only Server RBAC: Change user role on the server
export async function updateServerUserRole(userId: number, role: UserRole): Promise<void> {
  try {
    const { data } = await axios.put(`/api/auth/users/${userId}/role`, { role });
    if (!data.success) {
      throw new Error(data.error || 'خطا در تغییر نقش کاربر.');
    }
  } catch (err: any) {
    throw new Error(formatAuthError(err, 'خطا در به‌روزرسانی دسترسی کاربر در سرور.'));
  }
}

export async function createUserByAdmin(
  username: string, 
  password: string, 
  email: string, 
  phone: string, 
  role: string, 
  q1: string = '', 
  a1: string = '', 
  q2: string = '', 
  a2: string = ''
): Promise<void> {
  const normalizedUsername = username.trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,40}$/.test(normalizedUsername)) throw new Error('نام کاربری نامعتبر است.');
  if (password && !isValidPassword(password)) throw new Error('رمز عبور ضعیف است.');
  
  try {
    const { data } = await axios.post('/api/auth/create-user', {
      username: normalizedUsername,
      password,
      email: email.trim().toLowerCase(),
      phone: phone.trim(),
      role,
      q1: q1.trim(),
      a1: a1.trim(),
      q2: q2.trim(),
      a2: a2.trim()
    });

    if (!data.success) {
      throw new Error(data.error || 'خطا در ایجاد کاربر در سرور.');
    }

    // Mirror to Dexie for immediate client-side reactive list
    try {
      const salt = randomSalt();
      const passwordHash = password ? await derivePasswordHash(password, salt) : '';
      const existing = await db.users.where('username').equals(normalizedUsername).first();
      if (existing) {
        await db.users.update(existing.id!, {
          role: role as any,
          phone: phone.trim(),
          email: email.trim()
        });
      } else {
        await db.users.add({
          id: data.user?.id,
          username: normalizedUsername,
          passwordHash,
          salt,
          role: role as any,
          phone: phone.trim(),
          email: email.trim(),
          createdAt: Date.now()
        });
      }
    } catch {}
  } catch (err: any) {
    throw new Error(formatAuthError(err, 'خطا در ایجاد کاربر در سرور.'));
  }
}

// Bot & Messenger Recovery Services (Bale, Telegram, Rubika, SMS)
export async function sendBotRecoveryOtp(identifier: string, platform: 'bale' | 'telegram' | 'rubika' | 'all' = 'all') {
  try {
    const { data } = await axios.post('/api/auth/bot-recovery/send-code', { identifier, platform });
    if (!data.success) {
      throw new Error(data.error || 'خطا در ارسال کد به پیام‌رسان');
    }
    return data;
  } catch (err: any) {
    throw new Error(formatAuthError(err, 'خطا در ارسال کد بازیابی به بات'));
  }
}

export async function verifyBotRecoveryAndResetPassword(username: string, code: string, newPassword?: string) {
  try {
    const { data } = await axios.post('/api/auth/bot-recovery/verify-and-reset', { username, code, newPassword });
    if (!data.success) {
      throw new Error(data.error || 'کد تایید نامعتبر است');
    }
    if (data.token) {
      setAuthToken(data.token);
      establishSession({
        id: data.user.id,
        username: data.user.username,
        role: data.user.role,
        roleLabel: data.user.roleLabel,
        token: data.token
      });
    }
    return data;
  } catch (err: any) {
    throw new Error(formatAuthError(err, 'کد تایید نامعتبر یا منقضی شده است'));
  }
}

export async function recoverUsernameViaBot(phoneOrEmail: string, platform: 'bale' | 'telegram' | 'rubika' | 'all' = 'all') {
  try {
    const { data } = await axios.post('/api/auth/bot-recovery/send-username', { phoneOrEmail, platform });
    if (!data.success) {
      throw new Error(data.error || 'حساب کاربری یافت نشد');
    }
    return data;
  } catch (err: any) {
    throw new Error(formatAuthError(err, 'حساب کاربری یافت نشد'));
  }
}

