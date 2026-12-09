import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { settings as settingsTable } from '../db/schema.ts';

export const DEFAULT_APP_SETTINGS: Record<string, any> = {
  id: 1,
  agencyId: 'default_agency',
  agencyName: 'مشاورین املاک من',
  slogan: 'بهترین انتخاب برای شما',
  phone1: '',
  phone2: '',
  fax: '',
  email: '',
  address: '',
  currency: 'تومان',
  commissionRate: 1,
  taxRate: 10,
  posIp: '192.168.1.100',
  posPort: '8888',
  posTerminalId: '',
  psp: 'سامان کیش',
  bankDetails: '',
  accountHolderName: '',
  accountNumber: '',
  cardNumber: '',
  shebaNumber: '',
  theme: 'blue',
  themeEffect: 'none',
  buttonStyle: 'default',
  glassIntensity: 'medium',
  pageTransitionEffect: 'fade',
  menuPosition: 'right',
  seasonTheme: 'auto',
  font: 'vazirmatn',
  invoiceLayout: 'standard',
  paperSize: 'a4',
  darkMode: false,
  authEnabled: false,
  biometricLoginEnabled: false,
  patternLockEnabled: false,
  autoSendInvoices: false,
  autoSendChequeReminder: false,
  autoSendRentReminder: false,
  baleToken: '',
  rubikaToken: '',
  telegramToken: '',
  additionalPhones: [],
  socialLinks: [],
  defaultMessages: {
    welcome:
      'سلام 🌹\nبه سامانه هوشمند اطلاع‌رسانی {نام_املاک} خوش آمدید.\n\nجهت استفاده از خدمات ربات، دریافت صورتحساب‌ها، فاکتورها و دسترسی به اطلاعات قراردادها در خدمت شما هستیم.',
    birthday: 'زادروزتان خجسته باد! با بهترین آرزوها، مشاور املاک شما.',
    contractExpiry: 'مشتری گرامی، موعد قرارداد شما به زودی به پایان می‌رسد. جهت تمدید با ما در تماس باشید.',
    rentPayment: 'مشتری گرامی، یادآوری می‌گردد موعد پرداخت اجاره بها نزدیک است.',
    chequeDue: 'مشتری گرامی، یادآوری می‌گردد سررسید چک شما به زودی می‌باشد.',
    businessCard: 'املاک ما - بهترین مشاور شما در منطقه. تلفن: {phone1}',
  },
};

export const AI_SECRET_FIELDS = [
  'geminiApiKey',
  'deepseekApiKey',
  'openaiApiKey',
  'claudeApiKey',
  'customAiToken',
] as const;

export const BOT_SECRET_FIELDS = [
  'telegramToken',
  'baleToken',
  'rubikaToken',
  'smsToken',
] as const;

export const AUTH_SECRET_FIELDS = [
  'patternLockCode',
  'biometricCredentialId',
] as const;

export function maskSecretValue(secret?: unknown): string {
  if (typeof secret !== 'string') return '';
  const clean = secret.trim();
  if (!clean) return '';
  if (clean.length <= 6) return '••••••';
  return `${clean.slice(0, 3)}••••••${clean.slice(-4)}`;
}

let cachedSettings: Record<string, any> | null = null;
let cacheTimestamp = 0;
const CACHE_TTL_MS = 10_000;

export function invalidateSettingsCache(): void {
  cachedSettings = null;
  cacheTimestamp = 0;
}

export async function getServerSettings(forceRefresh = false): Promise<Record<string, any>> {
  const now = Date.now();
  if (!forceRefresh && cachedSettings && now - cacheTimestamp < CACHE_TTL_MS) {
    return cachedSettings;
  }

  try {
    const rows = await db.select().from(settingsTable).where(eq(settingsTable.id, 1));
    if (rows.length > 0 && rows[0]?.data && typeof rows[0].data === 'object') {
      cachedSettings = { ...DEFAULT_APP_SETTINGS, ...(rows[0].data as Record<string, any>), id: 1 };
      cacheTimestamp = now;
      return cachedSettings;
    }

    const seeded = { ...DEFAULT_APP_SETTINGS, updatedAt: now };
    await db
      .insert(settingsTable)
      .values({ id: 1, agencyId: 'default_agency', updatedAt: now, data: seeded })
      .onConflictDoNothing({ target: settingsTable.id });

    cachedSettings = seeded;
    cacheTimestamp = now;
    return seeded;
  } catch (err) {
    console.error('Failed to read settings from PostgreSQL:', err);
    return cachedSettings || { ...DEFAULT_APP_SETTINGS };
  }
}

export async function saveServerSettings(
  incoming: Record<string, any>,
  actorRole?: string
): Promise<Record<string, any>> {
  const current = await getServerSettings(true);
  const next: Record<string, any> = {
    ...current,
    ...incoming,
    id: 1,
    updatedAt: Date.now(),
  };

  // Preserve server-stored secrets when incoming values are empty or masked placeholders
  // Exception: allow explicitly clearing patternLockCode when patternLockEnabled is turned off with empty string
  for (const field of [...AI_SECRET_FIELDS, ...BOT_SECRET_FIELDS, ...AUTH_SECRET_FIELDS]) {
    if (
      field === 'patternLockCode' &&
      incoming.patternLockEnabled === false &&
      incoming.patternLockCode === ''
    ) {
      next.patternLockCode = '';
      continue;
    }

    const val = incoming[field];
    const isEmptyOrMasked = typeof val !== 'string' || !val.trim() || val.includes('••••');
    if (isEmptyOrMasked && current[field]) {
      next[field] = current[field];
    } else if ((AI_SECRET_FIELDS as readonly string[]).includes(field) && actorRole !== 'developer') {
      next[field] = current[field];
    }
  }

  if (actorRole !== 'developer') {
    const aiConfigFields = [
      'aiProvider',
      'deepseekModel',
      'deepseekApiUrl',
      'openaiModel',
      'claudeModel',
      'customAiEndpoint',
      'customAiModel',
    ];
    for (const f of aiConfigFields) {
      if (current[f] !== undefined) {
        next[f] = current[f];
      }
    }
  }

  await db
    .insert(settingsTable)
    .values({
      id: 1,
      agencyId: next.agencyId || 'default_agency',
      updatedAt: next.updatedAt,
      data: next,
    })
    .onConflictDoUpdate({
      target: settingsTable.id,
      set: {
        agencyId: next.agencyId || 'default_agency',
        updatedAt: next.updatedAt,
        data: next,
      },
    });

  cachedSettings = next;
  cacheTimestamp = Date.now();
  return next;
}

export function getPublicAuthSettings(raw: Record<string, any>): Record<string, any> {
  return {
    agencyName: raw.agencyName || 'سامانه مدیریت مشاورین املاک فراز',
    slogan: raw.slogan || '',
    logoBase64: raw.logoBase64 || '',
    theme: raw.theme || 'blue',
    themeEffect: raw.themeEffect || 'none',
    buttonStyle: raw.buttonStyle || 'default',
    glassIntensity: raw.glassIntensity || 'medium',
    darkMode: Boolean(raw.darkMode),
    font: raw.font || 'vazirmatn',
    authEnabled: raw.authEnabled === true,
    biometricLoginEnabled: Boolean(raw.biometricLoginEnabled),
    patternLockEnabled: Boolean(raw.patternLockEnabled),
    patternLockConfigured: Boolean(raw.patternLockCode),
  };
}

/**
 * Returns settings safe for browser consumption: never leaks plaintext API keys,
 * bot tokens, or patternLockCode to the client.
 */
export function sanitizeSettingsForClient(raw: Record<string, any>, role?: string): Record<string, any> {
  const out: Record<string, any> = { ...raw, id: 1 };

  for (const f of AI_SECRET_FIELDS) {
    out[f] = role === 'developer' && raw[f] ? maskSecretValue(raw[f]) : '';
  }

  for (const f of BOT_SECRET_FIELDS) {
    if (role === 'admin' || role === 'developer') {
      out[f] = raw[f] ? maskSecretValue(raw[f]) : '';
    } else {
      out[f] = raw[f] ? 'configured' : '';
    }
  }

  // Never send patternLockCode in plaintext back to the client
  if (raw.patternLockCode) {
    out.patternLockConfigured = true;
    delete out.patternLockCode;
  } else {
    out.patternLockConfigured = false;
  }

  return out;
}
