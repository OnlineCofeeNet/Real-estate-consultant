import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';

import { getCleanEnv } from './env.ts';

// Ephemeral CSPRNG fallback if neither explicit keys nor platform DB/API credentials exist
const EPHEMERAL_FALLBACK = randomBytes(32);
const MIN_PRODUCTION_SECRET_LENGTH = 32;
let warnedDerivedSecrets = false;

function isProductionEnv(): boolean {
  return process.env.NODE_ENV === 'production';
}

function derivePlatformSeedMaterial(): string | null {
  const dbParts = [
    getCleanEnv('DATABASE_URL'),
    getCleanEnv('SQL_HOST'),
    getCleanEnv('SQL_DB_NAME'),
    getCleanEnv('SQL_USER'),
    getCleanEnv('SQL_PASSWORD'),
    getCleanEnv('SQL_ADMIN_PASSWORD'),
  ].filter((v): v is string => Boolean(v));

  if (dbParts.length > 0) {
    return createHmac('sha256', 'faraz-runtime-key-derivation-v1').update(dbParts.join('|'), 'utf8').digest('hex');
  }

  const fallbackParts = [getCleanEnv('GEMINI_API_KEY'), getCleanEnv('K_SERVICE')].filter(
    (v): v is string => Boolean(v)
  );
  if (fallbackParts.length === 0) return null;
  return createHmac('sha256', 'faraz-runtime-key-derivation-v1').update(fallbackParts.join('|'), 'utf8').digest('hex');
}

export function validateProductionSecrets(): void {
  if (!isProductionEnv()) return;

  const authSecret = getCleanEnv('AUTH_SECRET') || '';
  const dataKey = getCleanEnv('DATA_ENCRYPTION_KEY') || '';
  const strict = process.env.STRICT_ENV_SECRETS === 'true';

  if (authSecret.length > 0 && authSecret.length < MIN_PRODUCTION_SECRET_LENGTH) {
    throw new Error(
      `SECURITY_MISCONFIGURATION: AUTH_SECRET must be at least ${MIN_PRODUCTION_SECRET_LENGTH} characters in production.`
    );
  }
  if (dataKey.length > 0 && dataKey.length < MIN_PRODUCTION_SECRET_LENGTH) {
    throw new Error(
      `SECURITY_MISCONFIGURATION: DATA_ENCRYPTION_KEY must be at least ${MIN_PRODUCTION_SECRET_LENGTH} characters in production.`
    );
  }

  if (strict) {
    if (authSecret.length < MIN_PRODUCTION_SECRET_LENGTH) {
      throw new Error(
        `SECURITY_MISCONFIGURATION: AUTH_SECRET must be set and at least ${MIN_PRODUCTION_SECRET_LENGTH} characters in production.`
      );
    }
    if (dataKey.length < MIN_PRODUCTION_SECRET_LENGTH) {
      throw new Error(
        `SECURITY_MISCONFIGURATION: DATA_ENCRYPTION_KEY must be set and at least ${MIN_PRODUCTION_SECRET_LENGTH} characters in production.`
      );
    }
  } else if ((!authSecret || !dataKey) && !warnedDerivedSecrets) {
    warnedDerivedSecrets = true;
    console.warn(
      '[Security Notice] AUTH_SECRET or DATA_ENCRYPTION_KEY not explicitly configured; using derived runtime keys. Set 32+ char secrets for cross-deployment key persistence.'
    );
  }
}

export function getAuthSecret(): string {
  const envSecret = getCleanEnv('AUTH_SECRET') || '';
  if (envSecret.length >= MIN_PRODUCTION_SECRET_LENGTH) {
    return envSecret;
  }
  if (isProductionEnv()) {
    if (envSecret.length > 0 || process.env.STRICT_ENV_SECRETS === 'true') {
      throw new Error(
        `SECURITY_MISCONFIGURATION: AUTH_SECRET must be set and at least ${MIN_PRODUCTION_SECRET_LENGTH} characters in production.`
      );
    }
    const derived = derivePlatformSeedMaterial();
    if (derived) {
      return createHmac('sha256', derived).update('faraz:auth-secret:v1', 'utf8').digest('hex');
    }
    return EPHEMERAL_FALLBACK.toString('hex');
  }
  if (envSecret) return envSecret;
  const derived = derivePlatformSeedMaterial();
  if (derived) {
    return createHmac('sha256', derived).update('faraz:auth-secret:v1', 'utf8').digest('hex');
  }
  return EPHEMERAL_FALLBACK.toString('hex');
}

export function getEncryptionKey(): Buffer {
  const dedicated = getCleanEnv('DATA_ENCRYPTION_KEY') || '';
  if (dedicated.length >= MIN_PRODUCTION_SECRET_LENGTH) {
    return createHash('sha256').update(dedicated, 'utf8').digest();
  }
  if (isProductionEnv()) {
    if (dedicated.length > 0 || process.env.STRICT_ENV_SECRETS === 'true') {
      throw new Error(
        `SECURITY_MISCONFIGURATION: DATA_ENCRYPTION_KEY must be set and at least ${MIN_PRODUCTION_SECRET_LENGTH} characters in production.`
      );
    }
    return createHmac('sha256', getAuthSecret()).update('faraz:data-encryption-key:v1', 'utf8').digest();
  }
  const raw = dedicated || getCleanEnv('AUTH_SECRET') || '';
  if (raw) {
    return createHash('sha256').update(raw, 'utf8').digest();
  }
  const derived = derivePlatformSeedMaterial();
  if (derived) {
    return createHmac('sha256', getAuthSecret()).update('faraz:data-encryption-key:v1', 'utf8').digest();
  }
  return createHash('sha256').update(EPHEMERAL_FALLBACK).digest();
}

const ENC_PREFIX = 'enc:v1:';

export function encryptSensitive(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const str = String(value).trim();
  if (!str) return null;
  if (str.startsWith(ENC_PREFIX)) return str;

  const key = getEncryptionKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(str, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${ENC_PREFIX}${iv.toString('base64url')}:${tag.toString('base64url')}:${encrypted.toString('base64url')}`;
}

export function decryptSensitive(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const str = String(value);
  if (!str) return null;
  if (!str.startsWith(ENC_PREFIX)) return str;

  const rest = str.slice(ENC_PREFIX.length);
  const parts = rest.split(':');
  if (parts.length !== 3) return null;

  const [ivB64, tagB64, ctB64] = parts;
  const tryDecryptWith = (key: Buffer): string | null => {
    try {
      const iv = Buffer.from(ivB64, 'base64url');
      const tag = Buffer.from(tagB64, 'base64url');
      const ct = Buffer.from(ctB64, 'base64url');
      const decipher = createDecipheriv('aes-256-gcm', key, iv);
      decipher.setAuthTag(tag);
      const decrypted = Buffer.concat([decipher.update(ct), decipher.final()]);
      return decrypted.toString('utf8');
    } catch {
      return null;
    }
  };

  const primary = tryDecryptWith(getEncryptionKey());
  if (primary !== null) return primary;

  const derivedSeed = derivePlatformSeedMaterial();
  if (derivedSeed) {
    const derivedAuth = createHmac('sha256', derivedSeed).update('faraz:auth-secret:v1', 'utf8').digest('hex');
    const derivedKey = createHmac('sha256', derivedAuth).update('faraz:data-encryption-key:v1', 'utf8').digest();
    const fallback = tryDecryptWith(derivedKey);
    if (fallback !== null) return fallback;
  }

  return null;
}

export function createBlindIndex(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const normalized = String(value).trim().toLowerCase();
  if (!normalized) return null;
  return createHmac('sha256', getEncryptionKey()).update(normalized, 'utf8').digest('hex');
}

export function signServerData(data: string): string {
  return createHmac('sha256', getAuthSecret()).update(data, 'utf8').digest('base64url');
}

export function verifyServerData(data: string, signature: string): boolean {
  if (!signature || typeof signature !== 'string') return false;
  const expected = signServerData(data);
  const a = Buffer.from(signature, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
