import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';

const isProduction = process.env.NODE_ENV === 'production';

// Session/JWT signing secret — fail-fast in production when missing
let _ephemeralFallback: Buffer | null = null;

function getEphemeralFallback(): Buffer {
  if (!_ephemeralFallback) {
    _ephemeralFallback = randomBytes(32);
  }
  return _ephemeralFallback;
}

export function getAuthSecret(): string {
  const envSecret = (process.env.AUTH_SECRET || '').trim();
  if (envSecret) return envSecret;

  if (isProduction) {
    throw new Error(
      'AUTH_SECRET is required in production. Set a strong random secret (e.g. openssl rand -hex 32) and restart.',
    );
  }

  // Development only: ephemeral key (sessions invalid after restart)
  console.warn(
    '[security] AUTH_SECRET is not set — using an ephemeral in-memory key. Sessions will be invalid after restart.',
  );
  return getEphemeralFallback().toString('hex');
}

function getEncryptionKey(): Buffer {
  const raw = (process.env.DATA_ENCRYPTION_KEY || process.env.AUTH_SECRET || '').trim();
  if (raw) {
    return createHash('sha256').update(raw, 'utf8').digest();
  }
  if (isProduction) {
    throw new Error(
      'DATA_ENCRYPTION_KEY or AUTH_SECRET is required in production for sensitive data encryption.',
    );
  }
  return createHash('sha256').update(getEphemeralFallback()).digest();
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

  try {
    const [ivB64, tagB64, ctB64] = parts;
    const key = getEncryptionKey();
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
