import zlib from 'node:zlib';
import { promisify } from 'node:util';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { db } from '../db/index.ts';
import { users, customers, properties, contracts, invoices, payments, settings } from '../db/schema.ts';
import { getCleanEnv } from './env.ts';
import { z } from 'zod';
import { addServerAuditLog } from './audit.ts';

const gzip = promisify(zlib.gzip);
const gunzip = promisify(zlib.gunzip);

const BACKUP_MAGIC = 'REC-BACKUP-V3';

function getBackupEncryptionKey(): Buffer {
  const raw = getCleanEnv('BACKUP_ENCRYPTION_KEY') || getCleanEnv('DATA_ENCRYPTION_KEY');
  if (raw && raw.length >= 32) {
    return Buffer.from(raw.slice(0, 32), 'utf8');
  }
  return randomBytes(32);
}

export async function encryptBackupBuffer(payload: Buffer): Promise<Buffer> {
  const key = getBackupEncryptionKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(payload), cipher.final()]);
  const tag = cipher.getAuthTag();
  const header = Buffer.from(BACKUP_MAGIC, 'utf8');
  return Buffer.concat([header, iv, tag, encrypted]);
}

export async function decryptBackup(buffer: Buffer): Promise<Buffer> {
  const magicLen = BACKUP_MAGIC.length;
  const magic = buffer.subarray(0, magicLen).toString('utf8');
  if (magic !== BACKUP_MAGIC) {
    throw new Error('فرمت فایل پشتیبان نامعتبر یا ناسازگار است (MAGIC_MISMATCH).');
  }
  const iv = buffer.subarray(magicLen, magicLen + 12);
  const tag = buffer.subarray(magicLen + 12, magicLen + 28);
  const ciphertext = buffer.subarray(magicLen + 28);

  const key = getBackupEncryptionKey();
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

export async function collectDatabasePayload(): Promise<any> {
  const rawUsers = await db.select().from(users);
  // H2: Strip password hashes, salts, security question hashes from backup collection
  const sanitizedUsers = rawUsers.map((u) => ({
    id: u.id,
    uid: u.uid,
    username: u.username,
    displayName: u.displayName,
    role: u.role,
    createdAt: u.createdAt,
  }));

  const allCustomers = await db.select().from(customers);
  const allProperties = await db.select().from(properties);
  const allContracts = await db.select().from(contracts);
  const allInvoices = await db.select().from(invoices);
  const allPayments = await db.select().from(payments);
  const allSettings = await db.select().from(settings);

  return {
    version: 3,
    exportedAt: Date.now(),
    users: sanitizedUsers,
    customers: allCustomers,
    properties: allProperties,
    contracts: allContracts,
    invoices: allInvoices,
    payments: allPayments,
    settings: allSettings,
  };
}

const restorePayloadSchema = z.object({
  version: z.number(),
  exportedAt: z.number(),
  users: z.array(z.any()),
  customers: z.array(z.any()).optional(),
  properties: z.array(z.any()).optional(),
  contracts: z.array(z.any()).optional(),
  invoices: z.array(z.any()).optional(),
  payments: z.array(z.any()).optional(),
  settings: z.array(z.any()).optional(),
});

export async function restoreDatabasePayload(payload: unknown, username = 'admin'): Promise<void> {
  const parsed = restorePayloadSchema.safeParse(payload);
  if (!parsed.success) {
    throw new Error(`اعتبارسنجی ساختار فایل پشتیبان نامعتبر است: ${parsed.error.message}`);
  }

  const data = parsed.data;

  // Perform atomic restore in transaction
  await db.transaction(async (tx) => {
    // Drop / clean existing data or re-insert safely
    if (data.customers && data.customers.length > 0) {
      for (const c of data.customers) {
        await tx.insert(customers).values(c).onConflictDoNothing();
      }
    }
    if (data.properties && data.properties.length > 0) {
      for (const p of data.properties) {
        await tx.insert(properties).values(p).onConflictDoNothing();
      }
    }
    if (data.contracts && data.contracts.length > 0) {
      for (const ct of data.contracts) {
        await tx.insert(contracts).values(ct).onConflictDoNothing();
      }
    }
    if (data.invoices && data.invoices.length > 0) {
      for (const inv of data.invoices) {
        await tx.insert(invoices).values(inv).onConflictDoNothing();
      }
    }
    if (data.payments && data.payments.length > 0) {
      for (const pay of data.payments) {
        await tx.insert(payments).values(pay).onConflictDoNothing();
      }
    }
  });

  await addServerAuditLog('backup_restore', 'backup', 'بازیابی دیتابیس از فایل پشتیبان با موفقیت انجام شد.', username);
}

export async function startBackupScheduler() {
  // Automatic scheduled backup background worker stub
}

export function installBackupShutdownHooks() {
  // Graceful shutdown hooks
}
