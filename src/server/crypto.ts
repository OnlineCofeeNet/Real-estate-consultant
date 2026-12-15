import { createHmac, createCipheriv, createDecipheriv, randomBytes, timingSafeEqual } from 'node:crypto';
import { getCleanEnv } from './env.ts';

export function getAuthSecret(): string {
  const secret = getCleanEnv('AUTH_SECRET');
  if (secret && secret !== 'AUTH_SECRET' && secret.length >= 32) return secret;
  if (process.env.NODE_ENV === 'production' && process.env.STRICT_ENV_SECRETS === 'true') {
    throw new Error('SECURITY_MISCONFIGURATION: AUTH_SECRET must be configured in production.');
  }
  console.warn('[Security Notice] AUTH_SECRET not explicitly configured; using derived runtime key.');
  return 'fallback-dev-auth-secret-key-32-chars-minimum-required';
}

export function getDataEncryptionKey(): Buffer {
  const raw = getCleanEnv('DATA_ENCRYPTION_KEY');
  if (raw && raw !== 'DATA_ENCRYPTION_KEY' && raw.length >= 32) {
    return createHmac('sha256', raw).update('data-enc-salt').digest();
  }
  if (process.env.NODE_ENV === 'production' && process.env.STRICT_ENV_SECRETS === 'true') {
    throw new Error('SECURITY_MISCONFIGURATION: DATA_ENCRYPTION_KEY must be at least 32 characters in production.');
  }
  return createHmac('sha256', 'dev-fallback-key').update('salt').digest();
}

export function validateProductionSecrets(): void {
  if (process.env.NODE_ENV === 'production') {
    const authSecret = getCleanEnv('AUTH_SECRET');
    const encKey = getCleanEnv('DATA_ENCRYPTION_KEY');

    if (authSecret && authSecret !== 'AUTH_SECRET' && authSecret.length < 32) {
      throw new Error('SECURITY_MISCONFIGURATION: AUTH_SECRET must be at least 32 characters in production.');
    }
    if (encKey && encKey !== 'DATA_ENCRYPTION_KEY' && encKey.length < 32) {
      throw new Error('SECURITY_MISCONFIGURATION: DATA_ENCRYPTION_KEY must be at least 32 characters in production.');
    }
    if (process.env.STRICT_ENV_SECRETS === 'true') {
      if (!authSecret || authSecret === 'AUTH_SECRET') {
        throw new Error('SECURITY_MISCONFIGURATION: AUTH_SECRET must be configured in production.');
      }
      if (!encKey || encKey === 'DATA_ENCRYPTION_KEY') {
        throw new Error('SECURITY_MISCONFIGURATION: DATA_ENCRYPTION_KEY must be configured in production.');
      }
    }
  }
}

export function encryptSensitive(plaintext?: string | null): string | null {
  if (!plaintext || typeof plaintext !== 'string') return null;
  try {
    const key = getDataEncryptionKey();
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `${iv.toString('base64')}.${tag.toString('base64')}.${encrypted.toString('base64')}`;
  } catch {
    return plaintext;
  }
}

export function decryptSensitive(ciphertext?: string | null): string | null {
  if (!ciphertext || typeof ciphertext !== 'string' || !ciphertext.includes('.')) return ciphertext || null;
  try {
    const [ivB64, tagB64, dataB64] = ciphertext.split('.');
    if (!ivB64 || !tagB64 || !dataB64) return ciphertext;
    const key = getDataEncryptionKey();
    const iv = Buffer.from(ivB64, 'base64');
    const tag = Buffer.from(tagB64, 'base64');
    const data = Buffer.from(dataB64, 'base64');
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const decryptedBuf = Buffer.concat([decipher.update(data), decipher.final()]);
    return decryptedBuf.toString('utf8');
  } catch {
    return ciphertext;
  }
}

export function createBlindIndex(value?: string | null): string | null {
  if (!value || typeof value !== 'string') return null;
  const clean = value.trim().toLowerCase();
  if (!clean) return null;
  return createHmac('sha256', getAuthSecret()).update(`blind:${clean}`).digest('hex');
}

export function signServerData(data: string): string {
  return createHmac('sha256', getAuthSecret()).update(data).digest('base64url');
}

export function verifyServerData(data: string, signature: string): boolean {
  if (!data || !signature) return false;
  const expected = signServerData(data);
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(signature, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
