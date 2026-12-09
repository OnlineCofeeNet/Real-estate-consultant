import axios from 'axios';
import type { UserRole } from '../types';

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
  avatar?: string;
  role: UserRole;
  roleLabel?: string;
  createdAt: number;
  lastActivityAt: number;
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
  avatar?: string;
  role: UserRole;
  roleLabel: string;
  description: string;
  permissions: AppPermission[];
}

export interface PublicAuthSettings {
  agencyName: string;
  slogan: string;
  logoBase64: string;
  theme: string;
  themeEffect: string;
  buttonStyle: string;
  glassIntensity: string;
  darkMode: boolean;
  font: string;
  authEnabled: boolean;
  biometricLoginEnabled: boolean;
  patternLockEnabled: boolean;
  patternLockConfigured: boolean;
}

// Keep active session and CSRF token strictly in memory (HttpOnly cookies handle auth persistence)
let currentSession: StoredSession | null = null;
let inMemoryCsrfToken: string | null = null;
let csrfFetchPromise: Promise<string | null> | null = null;
const sessionSubscribers = new Set<() => void>();

// Remove any legacy client storage auth keys on startup
try {
  localStorage.removeItem('real-estate-auth-session');
  localStorage.removeItem('real-estate-auth-token');
  sessionStorage.removeItem('real-estate-auth-session');
  sessionStorage.removeItem('real-estate-auth-token');
} catch {}

axios.defaults.withCredentials = true;

export function subscribeSessionChange(callback: () => void): () => void {
  sessionSubscribers.add(callback);
  return () => {
    sessionSubscribers.delete(callback);
  };
}

function notifySessionChange(): void {
  for (const cb of sessionSubscribers) {
    try {
      cb();
    } catch {}
  }
}

function readCookieValue(name: string): string | null {
  try {
    const match = document.cookie
      .split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${name}=`));
    if (!match) return null;
    return decodeURIComponent(match.slice(name.length + 1));
  } catch {
    return null;
  }
}

export function getCsrfToken(): string | null {
  return inMemoryCsrfToken || readCookieValue('amlak_csrf');
}

export function setCsrfToken(token?: string | null): void {
  if (typeof token === 'string' && token.trim()) {
    inMemoryCsrfToken = token.trim();
  }
}

export async function ensureCsrfToken(): Promise<string | null> {
  const existing = getCsrfToken();
  if (existing) return existing;
  if (csrfFetchPromise) return csrfFetchPromise;

  csrfFetchPromise = axios
    .get('/api/auth/csrf', { withCredentials: true, timeout: 4000 })
    .then((res) => {
      const tok = res.data?.csrfToken || readCookieValue('amlak_csrf');
      if (tok) setCsrfToken(tok);
      return tok || null;
    })
    .catch(() => null)
    .finally(() => {
      csrfFetchPromise = null;
    });

  return csrfFetchPromise;
}

axios.interceptors.request.use(
  async (config) => {
    config.withCredentials = true;
    const method = (config.method || 'get').toUpperCase();
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
      const csrfToken = (await ensureCsrfToken()) || getCsrfToken();
      if (csrfToken && !config.headers['X-CSRF-Token']) {
        config.headers['X-CSRF-Token'] = csrfToken;
      }
      if (!config.headers['X-Requested-With']) {
        config.headers['X-Requested-With'] = 'XMLHttpRequest';
      }
    }
    return config;
  },
  (error) => Promise.reject(error)
);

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

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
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
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: fromBase64(salt), iterations: ITERATIONS, hash: 'SHA-256' },
    keyMaterial,
    256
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
  try {
    const state = readAttempts();
    sessionStorage.setItem(ATTEMPTS_KEY, JSON.stringify({ count: state.count + 1, firstAttemptAt: state.firstAttemptAt }));
  } catch {}
}

function assertLoginNotThrottled(): void {
  const state = readAttempts();
  if (state.count >= MAX_ATTEMPTS && Date.now() - state.firstAttemptAt < ATTEMPT_WINDOW_MS) {
    const seconds = Math.ceil((ATTEMPT_WINDOW_MS - (Date.now() - state.firstAttemptAt)) / 1000);
    throw new Error(`تعداد تلاش‌های ناموفق بیش از حد است. لطفاً ${seconds} ثانیه بعد دوباره تلاش نمایید.`);
  }
}

function clearFailedAttempts(): void {
  try {
    sessionStorage.removeItem(ATTEMPTS_KEY);
  } catch {}
}

export function isValidPassword(password: string): boolean {
  return typeof password === 'string' && password.length >= 8 && /[A-Za-z]/.test(password) && /\d/.test(password);
}

async function writeAuthAudit(description: string, entityId?: string): Promise<void> {
  if (!currentSession) return;
  try {
    await axios.post('/api/auditLogs', {
      action: 'login',
      entity: 'system',
      entityId: entityId || String(currentSession.userId),
      description,
      createdAt: Date.now(),
    });
  } catch {}
}

export function hasActiveSession(): boolean {
  if (!currentSession) return false;
  const now = Date.now();
  const expired =
    !currentSession.createdAt ||
    !currentSession.lastActivityAt ||
    now - currentSession.createdAt > SESSION_MAX_AGE_MS ||
    now - currentSession.lastActivityAt > SESSION_IDLE_TIMEOUT_MS;

  if (expired) {
    currentSession = null;
    notifySessionChange();
    return false;
  }
  return Boolean(currentSession.userId && currentSession.username && currentSession.role);
}

export function getSession(): StoredSession | null {
  if (!hasActiveSession()) return null;
  return currentSession;
}

export function touchSession(): boolean {
  if (!hasActiveSession() || !currentSession) return false;
  currentSession = {
    ...currentSession,
    lastActivityAt: Date.now(),
  };
  return true;
}

export function clearSession(): void {
  const previous = currentSession;
  currentSession = null;
  inMemoryCsrfToken = null;
  clearFailedAttempts();
  if (previous) {
    void axios.post('/api/auth/logout', {}).catch(() => {});
  }
  notifySessionChange();
}

export async function logout(): Promise<void> {
  currentSession = null;
  inMemoryCsrfToken = null;
  clearFailedAttempts();
  try {
    await axios.post('/api/auth/logout', {});
  } catch {}
  notifySessionChange();
}

export async function accountCount(): Promise<number> {
  try {
    const { data } = await axios.get('/api/auth/users-count', { timeout: 4000 });
    if (typeof data?.count === 'number') {
      return data.count;
    }
  } catch {}
  return 0;
}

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
      password,
    });

    if (!data?.success || !data?.user) {
      throw new Error(data?.error || 'خطا در ثبت کاربر مدیر در سرور.');
    }

    setCsrfToken(data.csrfToken);
    const session = establishSession({
      id: data.user.id,
      username: data.user.username,
      role: 'admin',
      roleLabel: data.user.roleLabel,
    });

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
    const { data } = await axios.post('/api/auth/login', {
      username: normalizedUsername,
      password,
    });

    if (!data?.success || !data?.user) {
      recordFailedAttempt();
      throw new Error(data?.error || 'نام کاربری یا رمز عبور اشتباه است.');
    }

    clearFailedAttempts();
    setCsrfToken(data.csrfToken);

    const session = establishSession({
      id: data.user.id,
      username: data.user.username,
      displayName: data.user.displayName || data.user.username,
      avatar: data.user.avatar || '',
      role: data.user.role,
      roleLabel: data.user.roleLabel,
    });

    await writeAuthAudit(`ورود موفق کاربر: ${data.user.username}`, String(data.user.id));
    return session;
  } catch (err: any) {
    recordFailedAttempt();
    throw new Error(formatAuthError(err, 'نام کاربری یا رمز عبور اشتباه است.'));
  }
}

function establishSession(user: {
  id: number;
  username: string;
  displayName?: string;
  avatar?: string;
  role: UserRole;
  roleLabel?: string;
}): StoredSession {
  const now = Date.now();
  const session: StoredSession = {
    userId: user.id,
    username: user.username,
    displayName: user.displayName || user.username,
    avatar: user.avatar || '',
    role: user.role,
    roleLabel: user.roleLabel,
    createdAt: now,
    lastActivityAt: now,
  };
  currentSession = session;
  notifySessionChange();
  return session;
}

export function updateStoredSessionProfile(updates: { displayName?: string; avatar?: string }): void {
  if (!currentSession) return;
  currentSession = {
    ...currentSession,
    ...(updates.displayName !== undefined ? { displayName: updates.displayName || currentSession.username } : {}),
    ...(updates.avatar !== undefined ? { avatar: updates.avatar } : {}),
    lastActivityAt: Date.now(),
  };
  notifySessionChange();
}

export async function fetchAvailableUsers(): Promise<{
  authEnabled: boolean;
  publicSettings?: PublicAuthSettings;
  users: SelectableUser[];
}> {
  try {
    const { data } = await axios.get('/api/auth/available-users', { timeout: 5000 });
    if (data?.success && Array.isArray(data.users)) {
      if (data.csrfToken) setCsrfToken(data.csrfToken);
      return {
        authEnabled: Boolean(data.authEnabled),
        publicSettings: data.publicSettings,
        users: data.users,
      };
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
        permissions: [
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
      },
      {
        id: 2,
        username: 'management',
        displayName: 'management/admin',
        role: 'admin',
        roleLabel: 'مدیریت / ادمین (Management/Admin)',
        description: 'مدیریت آژانس، گزارش‌ها، مالی و حسابداری، تنظیمات، کاربران، فایل‌ها و قراردادها',
        permissions: [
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
      },
      {
        id: 3,
        username: 'user',
        displayName: 'user',
        role: 'user',
        roleLabel: 'کاربر سیستم (User)',
        description: 'دسترسی عملیاتی به داشبورد، املاک و فایل‌ها، تابلو، مشتریان، قراردادها و مکاتبات',
        permissions: ['dashboard', 'properties', 'customers', 'contracts', 'correspondence'],
      },
    ],
  };
}

export async function loginWithUserSelection(username: string): Promise<StoredSession> {
  const normalizedUsername = username.trim().toLowerCase();
  try {
    const { data } = await axios.post('/api/auth/select-user', {
      username: normalizedUsername,
    });
    if (!data?.success || !data?.user) {
      throw new Error(data?.error || 'خطا در ورود با کاربر انتخاب‌شده.');
    }

    clearFailedAttempts();
    setCsrfToken(data.csrfToken);

    const session = establishSession({
      id: data.user.id,
      username: data.user.username,
      displayName: data.user.displayName || data.user.username,
      avatar: data.user.avatar || '',
      role: data.user.role,
      roleLabel: data.user.roleLabel,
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
    password,
  });
  if (!data?.success || !data?.user) {
    throw new Error(data?.error || 'خطا در ثبت رمز عبور اولیه.');
  }
  clearFailedAttempts();
  setCsrfToken(data.csrfToken);
  const session = establishSession({
    id: data.user.id,
    username: data.user.username,
    displayName: data.user.displayName || data.user.username,
    avatar: data.user.avatar || '',
    role: data.user.role,
    roleLabel: data.user.roleLabel,
  });
  await writeAuthAudit(`تنظیم رمز عبور اولیه و ورود: ${data.user.username}`, String(data.user.id));
  return session;
}

export async function loginWithPattern(patternCode: string): Promise<StoredSession> {
  try {
    const { data } = await axios.post('/api/auth/login-pattern', { patternCode });
    if (!data?.success || !data?.user) {
      throw new Error(data?.error || 'الگوی رسم‌شده صحیح نمی‌باشد.');
    }
    clearFailedAttempts();
    setCsrfToken(data.csrfToken);
    const session = establishSession({
      id: data.user.id,
      username: data.user.username,
      displayName: data.user.displayName || 'management/admin (الگو)',
      avatar: data.user.avatar || '',
      role: data.user.role,
      roleLabel: data.user.roleLabel,
    });
    await writeAuthAudit('ورود موفقیت‌آمیز از طریق الگوی تصویری (Pattern Lock)');
    return session;
  } catch (err: any) {
    throw new Error(formatAuthError(err, 'الگوی رسم‌شده صحیح نمی‌باشد.'));
  }
}

export async function loginWithBiometric(credentialId?: string): Promise<StoredSession> {
  try {
    const { data } = await axios.post('/api/auth/login-biometric', { credentialId });
    if (!data?.success || !data?.user) {
      throw new Error(data?.error || 'اعتبارسنجی بیومتریک نامعتبر است.');
    }
    clearFailedAttempts();
    setCsrfToken(data.csrfToken);
    const session = establishSession({
      id: data.user.id,
      username: data.user.username,
      displayName: data.user.displayName || 'management/admin (اثر انگشت)',
      avatar: data.user.avatar || '',
      role: data.user.role,
      roleLabel: data.user.roleLabel,
    });
    await writeAuthAudit('ورود موفقیت‌آمیز از طریق اثر انگشت (Biometric)');
    return session;
  } catch (err: any) {
    throw new Error(formatAuthError(err, 'احراز هویت بیومتریک ناموفق بود.'));
  }
}

export async function verifyServerAccess(
  permission: AppPermission
): Promise<{ allowed: boolean; role: UserRole; error?: string }> {
  try {
    const { data } = await axios.post('/api/auth/verify-access', { permission });
    if (data.allowed) {
      if (currentSession && currentSession.role !== data.role) {
        currentSession = { ...currentSession, role: data.role };
        notifySessionChange();
      }
      return { allowed: true, role: data.role };
    }
    return { allowed: false, role: data.role, error: data.error };
  } catch (err: any) {
    if (err.response?.status === 401) {
      currentSession = null;
      notifySessionChange();
      return { allowed: false, role: 'pending', error: 'جلسه کاری شما منقضی شده است. لطفاً مجدداً وارد شوید.' };
    }
    if (err.response?.status === 403) {
      const serverRole = err.response?.data?.role || 'agent';
      return {
        allowed: false,
        role: serverRole,
        error: err.response?.data?.error || 'شما مجوز دسترسی به این ماژول را ندارید.',
      };
    }
    return { allowed: false, role: currentSession?.role || 'pending', error: 'عدم دسترسی به سرور جهت تأیید هویت.' };
  }
}

export async function verifyServerSession(): Promise<StoredSession | null> {
  try {
    const { data } = await axios.get('/api/auth/me');
    if (data?.authenticated && data?.user) {
      setCsrfToken(data.csrfToken);
      return establishSession({
        id: data.user.id,
        username: data.user.username,
        displayName: data.user.displayName || data.user.username,
        avatar: data.user.avatar || '',
        role: data.user.role,
        roleLabel: data.user.roleLabel,
      });
    }
    currentSession = null;
    notifySessionChange();
    return null;
  } catch (err: any) {
    if (err.response?.status === 401 || err.response?.status === 403) {
      currentSession = null;
      notifySessionChange();
      return null;
    }
    return currentSession;
  }
}

export function canAccess(role: UserRole, permission: AppPermission): boolean {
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
      return false;

    case 'finance':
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
      a2,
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
      newPassword,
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

export async function getMyProfile(): Promise<{
  id: number;
  username: string;
  displayName?: string;
  avatar?: string;
  role: UserRole;
  phone: string;
  email: string;
  securityQuestion1: string;
  securityQuestion2: string;
}> {
  const { data } = await axios.get('/api/auth/me/profile');
  if (!data?.success || !data?.profile) {
    throw new Error(data?.error || 'خطا در دریافت اطلاعات پروفایل');
  }
  return data.profile;
}

export async function updateMyProfile(payload: {
  displayName?: string;
  avatar?: string;
  phone: string;
  email?: string;
  securityQuestion1: string;
  securityAnswer1?: string;
  securityQuestion2: string;
  securityAnswer2?: string;
}): Promise<{ displayName?: string; avatar?: string }> {
  try {
    const { data } = await axios.put('/api/auth/me/profile', payload);
    if (!data?.success) {
      throw new Error(data?.error || 'خطا در بروزرسانی پروفایل.');
    }
    if (data?.profile) {
      updateStoredSessionProfile({
        displayName: data.profile.displayName,
        avatar: data.profile.avatar,
      });
      return data.profile;
    }
    return {};
  } catch (err: any) {
    throw new Error(formatAuthError(err, 'خطا در بروزرسانی پروفایل.'));
  }
}

export async function fetchServerUsers(): Promise<any[]> {
  const { data } = await axios.get('/api/auth/users');
  return data.users || [];
}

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
  if (!isValidPassword(password)) throw new Error('رمز عبور ضعیف است.');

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
      a2: a2.trim(),
    });

    if (!data.success) {
      throw new Error(data.error || 'خطا در ایجاد کاربر در سرور.');
    }
  } catch (err: any) {
    throw new Error(formatAuthError(err, 'خطا در ایجاد کاربر در سرور.'));
  }
}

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

export async function verifyBotRecoveryAndResetPassword(
  username: string,
  code: string,
  newPassword?: string,
  options?: { deferSession?: boolean }
) {
  try {
    const { data } = await axios.post('/api/auth/bot-recovery/verify-and-reset', { username, code, newPassword });
    if (!data.success) {
      throw new Error(data.error || 'کد تایید نامعتبر است');
    }
    const finalizeSession = () => {
      if (data.user) {
        setCsrfToken(data.csrfToken);
        return establishSession({
          id: data.user.id,
          username: data.user.username,
          displayName: data.user.displayName || data.user.username,
          avatar: data.user.avatar || '',
          role: data.user.role,
          roleLabel: data.user.roleLabel,
        });
      }
      return null;
    };

    if (data.user && !options?.deferSession) {
      finalizeSession();
    } else if (data.csrfToken) {
      setCsrfToken(data.csrfToken);
    }

    return { ...data, finalizeSession };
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
