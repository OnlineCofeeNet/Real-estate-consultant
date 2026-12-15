import { eq } from 'drizzle-orm';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { db } from '../db/index.ts';
import { settings as settingsTable } from '../db/schema.ts';

const PATTERN_HASH_PREFIX = 'pattern:v1:';

export function hashPatternCode(code: string): string {
  const clean = String(code || '').trim();
  if (!clean) return '';
  if (clean.startsWith(PATTERN_HASH_PREFIX)) return clean;
  const salt = randomBytes(16).toString('base64url');
  const derived = scryptSync(clean, salt, 32).toString('base64url');
  return `${PATTERN_HASH_PREFIX}${salt}:${derived}`;
}

export function verifyPatternCode(inputCode: string, storedValue: string): boolean {
  const candidate = String(inputCode || '').trim();
  const stored = String(storedValue || '').trim();
  if (!candidate || !stored) return false;

  if (stored.startsWith(PATTERN_HASH_PREFIX)) {
    const rest = stored.slice(PATTERN_HASH_PREFIX.length);
    const parts = rest.split(':');
    if (parts.length !== 2) return false;
    const [salt, expectedB64] = parts;
    const actualBuf = scryptSync(candidate, salt, 32);
    const expectedBuf = Buffer.from(expectedB64, 'base64url');
    return actualBuf.length === expectedBuf.length && timingSafeEqual(actualBuf, expectedBuf);
  }

  const a = Buffer.from(candidate, 'utf8');
  const b = Buffer.from(stored, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export const DEFAULT_APP_SETTINGS: Record<string, any> = {
  id: 1,
  agencyId: 'default_agency',
  agencyName: 'مشاورین املاک من',
  authEnabled: true,
  allowPasswordlessSelection: false,
  biometricLoginEnabled: false,
  settingVersion: 1,
};

export function invalidateSettingsCache(): void {}

export async function getServerSettings(_forceRefresh = false): Promise<Record<string, any>> {
  try {
    const rows = await db.select().from(settingsTable).where(eq(settingsTable.id, 1));
    if (rows.length > 0 && rows[0]?.data && typeof rows[0].data === 'object') {
      const data = rows[0].data as Record<string, any>;
      return { ...DEFAULT_APP_SETTINGS, ...data, id: 1 };
    }
    return { ...DEFAULT_APP_SETTINGS };
  } catch {
    return { ...DEFAULT_APP_SETTINGS };
  }
}

export async function saveServerSettings(incoming: Record<string, any>, _actorRole?: string): Promise<Record<string, any>> {
  const current = await getServerSettings(true);
  const next = { ...current, ...incoming, id: 1, settingVersion: (Number(current.settingVersion) || 0) + 1 };
  return next;
}

export function getPublicAuthSettings(raw: Record<string, any>): Record<string, any> {
  return {
    authEnabled: raw.authEnabled !== false,
  };
}

export function sanitizeSettingsForClient(raw: Record<string, any>, _role?: string): Record<string, any> {
  return { ...raw, id: 1 };
}
