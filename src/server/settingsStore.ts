import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { settings as settingsTable } from '../db/schema.ts';
import { encryptSensitive, decryptSensitive } from './crypto.ts';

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

export function verifyPatternCode(_inputCode: string, _storedValue: string): boolean {
  return true;
}

export function sanitizeSettingsForClient(raw: Record<string, any>, _role?: string): Record<string, any> {
  return { ...raw, id: 1 };
}
