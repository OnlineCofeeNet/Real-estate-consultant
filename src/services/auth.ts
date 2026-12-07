import axios from 'axios';
import { db } from '../db/db';
import type { AuthUser, UserRole } from '../types';
import { storeAuthToken, readAuthToken, clearAuthTokenStorage } from './auth-credentials';

const SESSION_KEY = 'real-estate-auth-session';
const TOKEN_KEY = 'real-estate-auth-token';
const ATTEMPTS_KEY = 'real-estate-auth-attempts';
const ITERATIONS = 310_000;
const SESSION_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const SESSION_IDLE_TIMEOUT_MS = 60 * 60 * 1000;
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
  | 'developer' | 'settings' | 'hardware' | 'users' | 'backup' | 'finance'
  | 'reports' | 'contracts' | 'properties' | 'customers' | 'correspondence' | 'dashboard';

export interface SelectableUser {
  id: number;
  username: string;
  displayName: string;
  role: UserRole;
  roleLabel: string;
  description: string;
  permissions: AppPermission[];
}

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
    if (!trimmed || trimmed === '[object Object]' || trimmed === 'null' || trimmed === 'undefined') return fallback;
    return trimmed;
  }
  if (typeof err === 'object') {
    const obj = err as any;
    const resData = obj.response?.data;
    if (typeof resData === 'string' && resData.trim() && !resData.startsWith('<') && resData !== '[object Object]') return resData.trim();
    if (resData && typeof resData === 'object') {
      if (typeof resData.error === 'string' && resData.error && resData.error !== '[object Object]') return resData.error.trim();
      if (typeof resData.message === 'string' && resData.message && resData.message !== '[object Object]') return resData.message.trim();
    }
    if (typeof obj.message === 'string' && obj.message && obj.message !== '[object Object]') {
      if (obj.message.includes('Network Error')) return 'خطا در برقراری ارتباط با سرور. لطفاً اتصال اینترنت خود را بررسی فرمایید.';
      if (obj.message.includes('401')) return 'نام کاربری یا رمز عبور اشتباه است.';
      if (obj.message.includes('403')) return 'دسترسی غیرمجاز یا حساب در انتظار تأیید است.';
      return obj.message.trim();
    }
  }
  return fallback;
}

export function getAuthToken(): string | null {
  return readAuthToken(TOKEN_KEY);
}

export function setAuthToken(token: string): void {
  storeAuthToken(TOKEN_KEY, token);
}

export function clearAuthToken(): void {
  clearAuthTokenStorage(TOKEN_KEY);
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
  const keyMaterial = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: fromBase64(salt), iterations: ITERATIONS, hash: 'SHA-256' }, keyMaterial, 256);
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
    await db.auditLogs.add({ action: 'login', entity: 'system', entityId, description, createdAt: Date.now() });
  } catch {}
}

export function hasActiveSession(): boolean {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY) || localStorage.getItem(SESSION_KEY);
    if (!raw) return false;
    const session = JSON.parse(raw) as StoredSession;
    const now = Date.now();
    const expired = !session.createdAt || !session.lastActivityAt || now - session.createdAt > SESSION_MAX_AGE_MS || now - session.lastActivityAt > SESSION_IDLE_TIMEOUT_MS;
    if (expired) { clearSession(); return false; }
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

export async function accountCount(): Promise<number> {
  try {
    const { data } = await axios.get('/api/auth/users-count', { timeout: 3000 });
    if (typeof data?.count === 'number') return data.count;
  } catch {}
  return db.users.count();
}

function establishSession(user: { id: number; username: string; displayName?: string; role: UserRole; roleLabel?: string; token?: string }): StoredSession {
  const now = Date.now();
  const session: StoredSession = {
    userId: user.id, username: user.username, displayName: user.displayName || user.username,
    role: user.role, roleLabel: user.roleLabel, token: user.token, createdAt: now, lastActivityAt: now,
  };
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  return session;
}

export async function createFirstAdmin(username: string, password: string): Promise<StoredSession> {
  const normalizedUsername = username.trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,40}$/.test(normalizedUsername)) throw new Error('نام کاربری باید ۳ تا ۴۰ کاراکتر و فقط شامل حروف انگلیسی، عدد، نقطه، خط تیره یا زیرخط باشد.');
  if (!isValidPassword(password)) throw new Error('رمز عبور باید حداقل ۸ کاراکتر و شامل حداقل یک حرف و یک عدد باشد.');
  try {
    const { data } = await axios.post('/api/auth/first-admin', { username: normalizedUsername, password });
    if (!data.success || !data.token) throw new Error(data.error || 'خطا در ثبت کاربر مدیر در سرور.');
    setAuthToken(data.token);
    const session = establishSession({ id: data.user.id, username: data.user.username, role: 'admin', roleLabel: data.user.roleLabel, token: data.token });
    try { await db.users.add({ id: data.user.id, username: data.user.username, role: 'admin', passwordHash: '', salt: '', createdAt: Date.now() }); } catch {}
    await writeAuthAudit(`ایجاد حساب مدیر اولیه: ${normalizedUsername}`, String(data.user.id));
    return session;
  } catch (err: any) {
    throw new Error(formatAuthError(err, 'خطا در ایجاد حساب مدیر در سرور.'));
  }
}

export async function login(username: string, password: string): Promise<StoredSession> {
  assertLoginNotThrottled();
  const normalizedUsername = username.trim().toLowerCase();
  try {
    const response = await axios.post('/api/auth/login', { username: normalizedUsername, password });
    const data = response.data;
    if (!data.success || !data.token) {
      recordFailedAttempt();
      await writeAuthAudit(`ورود ناموفق برای نام کاربری: ${normalizedUsername}`);
      throw new Error(data.error || 'نام کاربری یا رمز عبور اشتباه است.');
    }
    clearFailedAttempts();
    setAuthToken(data.token);
    const session = establishSession({ id: data.user.id, username: data.user.username, role: data.user.role, roleLabel: data.user.roleLabel, token: data.token });
    try {
      const existing = await db.users.where('username').equals(normalizedUsername).first();
      if (existing) await db.users.update(existing.id!, { lastLoginAt: Date.now(), role: data.user.role });
      else await db.users.add({ id: data.user.id, username: data.user.username, role: data.user.role, passwordHash: '', salt: '', lastLoginAt: Date.now(), createdAt: Date.now() });
    } catch {}
    await writeAuthAudit(`ورود موفق کاربر: ${data.user.username}`, String(data.user.id));
    return session;
  } catch (err: any) {
    recordFailedAttempt();
    throw new Error(formatAuthError(err, 'نام کاربری یا رمز عبور اشتباه است.'));
  }
}

export async function fetchAvailableUsers(): Promise<{ authEnabled: boolean; users: SelectableUser[] }> {
  try {
    const { data } = await axios.get('/api/auth/available-users', { timeout: 5000 });
    if (data?.success && Array.isArray(data.users)) return { authEnabled: Boolean(data.authEnabled), users: data.users };
  } catch {}
  return {
    authEnabled: false,
    users: [
      { id: 1, username: 'development', displayName: 'development', role: 'developer', roleLabel: 'توسعه‌دهنده سیستم (Development)', description: 'دسترسی کامل سیستم', permissions: ['developer', 'settings', 'hardware', 'users', 'backup', 'finance', 'reports', 'contracts', 'properties', 'customers', 'correspondence', 'dashboard'] },
      { id: 2, username: 'management', displayName: 'management/admin', role: 'admin', roleLabel: 'مدیریت / ادمین (Management/Admin)', description: 'مدیریت آژانس', permissions: ['settings', 'hardware', 'users', 'backup', 'finance', 'reports', 'contracts', 'properties', 'customers', 'correspondence', 'dashboard'] },
      { id: 3, username: 'user', displayName: 'user', role: 'user', roleLabel: 'کاربر سیستم (User)', description: 'دسترسی عملیاتی', permissions: ['dashboard', 'properties', 'customers', 'contracts', 'correspondence'] },
    ],
  };
}

export async function loginWithUserSelection(username: string): Promise<StoredSession> {
  const normalizedUsername = username.trim().toLowerCase();
  try {
    const { data } = await axios.post('/api/auth/select-user', { username: normalizedUsername });
    if (!data.success || !data.token) throw new Error(data.error || 'خطا در ورود با کاربر انتخاب‌شده.');
    clearFailedAttempts();
    setAuthToken(data.token);
    const session = establishSession({ id: data.user.id, username: data.user.username, displayName: data.user.displayName || data.user.username, role: data.user.role, roleLabel: data.user.roleLabel, token: data.token });
    await writeAuthAudit(`ورود بدون رمز با انتخاب کاربر: ${data.user.displayName || data.user.username}`, String(data.user.id));
    return session;
  } catch (err: any) {
    throw new Error(formatAuthError(err, 'ورود با کاربر انتخاب‌شده انجام نشد.'));
  }
}

export async function claimInitialPassword(username: string, password: string): Promise<StoredSession> {
  const normalizedUsername = username.trim().toLowerCase();
  if (!isValidPassword(password)) throw new Error('رمز عبور باید حداقل ۸ کاراکتر و شامل حروف و ارقام باشد.');
  const { data } = await axios.post('/api/auth/claim-password', { username: normalizedUsername, password });
  if (!data?.success || !data?.token) throw new Error(data?.error || 'خطا در ثبت رمز عبور اولیه.');
  clearFailedAttempts();
  setAuthToken(data.token);
  const session = establishSession({ id: data.user.id, username: data.user.username, displayName: data.user.displayName || data.user.username, role: data.user.role, roleLabel: data.user.roleLabel, token: data.token });
  await writeAuthAudit(`تنظیم رمز عبور اولیه و ورود: ${data.user.username}`, String(data.user.id));
  return session;
}

export function establishDirectAccessSession(): StoredSession {
  return establishSession({ id: 2, username: 'management', displayName: 'management/admin', role: 'admin', roleLabel: 'مدیریت / ادمین' });
}

export async function loginWithPattern(patternCode: string): Promise<StoredSession> {
  const settings = await db.settings.get(1);
  if (!settings?.patternLockCode) throw new Error('الگوی ورود تنظیم نشده است.');
  if (settings.patternLockCode !== patternCode) throw new Error('الگوی رسم‌شده صحیح نمی‌باشد.');
  clearFailedAttempts();
  const session = establishSession({ id: 2, username: 'management', displayName: 'management/admin (الگو)', role: 'admin', roleLabel: 'مدیریت / ادمین' });
  await writeAuthAudit('ورود موفقیت‌آمیز از طریق الگوی تصویری (Pattern Lock)');
  return session;
}

export async function loginWithBiometric(): Promise<StoredSession> {
  const settings = await db.settings.get(1);
  if (!settings?.biometricLoginEnabled) throw new Error('ورود با اثر انگشت در تنظیمات فعال نیست.');
  clearFailedAttempts();
  const session = establishSession({ id: 2, username: 'management', displayName: 'management/admin (اثر انگشت)', role: 'admin', roleLabel: 'مدیریت / ادمین' });
  await writeAuthAudit('ورود موفقیت‌آمیز از طریق اثر انگشت (Biometric)');
  return session;
}

export async function verifyServerAccess(module: string): Promise<boolean> {
  try {
    const { data } = await axios.get(`/api/auth/check-access?module=${encodeURIComponent(module)}`, { timeout: 4000 });
    return Boolean(data?.allowed ?? data?.success);
  } catch {
    return hasActiveSession();
  }
}
