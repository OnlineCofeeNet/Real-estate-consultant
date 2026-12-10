import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import zlib from 'zlib';
import { promisify } from 'util';
import { z } from 'zod';
import { sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  users,
  customers,
  contracts,
  invoices,
  payments,
  messageLogs,
  auditLogs,
  settings,
  properties,
  areas,
  propertyImages,
  propertyMedia,
  propertyRequests,
  propertyShares,
  accounts,
  journalEntries,
  cheques,
  guarantees,
  expenses,
  deletedItems,
  correspondences,
  tickets,
} from '../db/schema.ts';
import { getEncryptionKey } from './crypto.ts';
import { getCleanEnv } from './env.ts';
import { invalidateSettingsCache } from './settingsStore.ts';
import { addServerAuditLog } from './audit.ts';
import { getStorageDriver, saveBuffer } from './storage.ts';

const gzip = promisify(zlib.gzip);
const gunzip = promisify(zlib.gunzip);

const DEFAULT_INTERVAL_MINUTES = 30;
const DEFAULT_RETENTION = 30;
const BACKUP_DIR = path.join(process.cwd(), 'backups');
const BOT_FILES = ['bot-users.json'];
const MAGIC_V2 = Buffer.from('REC-BACKUP-V2');
const MAGIC_V3 = Buffer.from('REC-BACKUP-V3');
const ALGORITHM = 'aes-256-gcm';

export interface BackupConfig {
  enabled: boolean;
  intervalMinutes: number;
  backupOnExit: boolean;
  retentionCount: number;
}

export interface BackupRecord {
  fileName: string;
  createdAt: number;
  sizeBytes: number;
  encrypted: boolean;
}

const defaults: BackupConfig = {
  enabled: true,
  intervalMinutes: DEFAULT_INTERVAL_MINUTES,
  backupOnExit: true,
  retentionCount: DEFAULT_RETENTION,
};

let heartbeatTimer: NodeJS.Timeout | null = null;
let lastScheduledBackupAt = 0;
let backupInProgress = false;
let shutdownBackupStarted = false;

function ensureBackupDir() {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
}

function getBackupSecretMaterial(): string {
  const dedicated = getCleanEnv('BACKUP_ENCRYPTION_KEY') || '';
  if (dedicated) {
    if (process.env.NODE_ENV === 'production' && dedicated.length < 32) {
      throw new Error('BACKUP_ENCRYPTION_KEY must be at least 32 characters in production.');
    }
    return dedicated;
  }
  const dataKey = getCleanEnv('DATA_ENCRYPTION_KEY') || '';
  if (dataKey) {
    if (process.env.NODE_ENV === 'production' && dataKey.length < 32) {
      throw new Error('DATA_ENCRYPTION_KEY must be at least 32 characters in production.');
    }
    return dataKey;
  }
  if (process.env.NODE_ENV === 'production' && process.env.STRICT_ENV_SECRETS === 'true') {
    throw new Error('BACKUP_ENCRYPTION_KEY or DATA_ENCRYPTION_KEY must be configured with at least 32 characters.');
  }
  return getEncryptionKey().toString('hex');
}

function deriveV3Key(salt: Buffer): Buffer {
  return crypto.scryptSync(getBackupSecretMaterial(), salt, 32);
}

function legacyV2Key(): Buffer {
  return crypto.createHash('sha256').update(getBackupSecretMaterial(), 'utf8').digest();
}

function normalizeConfig(raw: any): BackupConfig {
  return {
    enabled: raw?.enabled !== false,
    intervalMinutes: Math.max(1, Math.min(24 * 60, Number(raw?.intervalMinutes) || DEFAULT_INTERVAL_MINUTES)),
    backupOnExit: raw?.backupOnExit !== false,
    retentionCount: Math.max(1, Math.min(365, Number(raw?.retentionCount) || DEFAULT_RETENTION)),
  };
}

export async function getBackupConfig(): Promise<BackupConfig> {
  try {
    const rows = await db.select().from(settings);
    return normalizeConfig((rows[0]?.data as any)?.backupSettings);
  } catch (error) {
    console.warn('Backup settings could not be loaded; defaults are used.', error);
    return defaults;
  }
}

const BACKUP_TABLES: Record<string, any> = {
  customers,
  contracts,
  invoices,
  payments,
  messageLogs,
  auditLogs,
  settings,
  properties,
  areas,
  propertyImages,
  propertyMedia,
  propertyRequests,
  propertyShares,
  accounts,
  journalEntries,
  cheques,
  guarantees,
  expenses,
  deletedItems,
  correspondences,
  tickets,
};

async function collectDatabase() {
  const entries = await Promise.all([
    db.select().from(users),
    db.select().from(customers),
    db.select().from(contracts),
    db.select().from(invoices),
    db.select().from(payments),
    db.select().from(messageLogs),
    db.select().from(auditLogs),
    db.select().from(settings),
    db.select().from(properties),
    db.select().from(areas),
    db.select().from(propertyImages),
    db.select().from(propertyMedia),
    db.select().from(propertyRequests),
    db.select().from(propertyShares),
    db.select().from(accounts),
    db.select().from(journalEntries),
    db.select().from(cheques),
    db.select().from(guarantees),
    db.select().from(expenses),
    db.select().from(deletedItems),
    db.select().from(correspondences),
    db.select().from(tickets),
  ]);

  return {
    users: entries[0],
    customers: entries[1],
    contracts: entries[2],
    invoices: entries[3],
    payments: entries[4],
    messageLogs: entries[5],
    auditLogs: entries[6],
    settings: entries[7],
    properties: entries[8],
    areas: entries[9],
    propertyImages: entries[10],
    propertyMedia: entries[11],
    propertyRequests: entries[12],
    propertyShares: entries[13],
    accounts: entries[14],
    journalEntries: entries[15],
    cheques: entries[16],
    guarantees: entries[17],
    expenses: entries[18],
    deletedItems: entries[19],
    correspondences: entries[20],
    tickets: entries[21],
  };
}

async function collectBotFiles() {
  const files: Record<string, unknown> = {};
  for (const name of BOT_FILES) {
    try {
      const filePath = path.join(process.cwd(), name);
      if (fs.existsSync(filePath)) files[name] = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } catch (error) {
      console.warn(`Could not include ${name} in backup.`, error);
    }
  }
  return files;
}

export async function encryptBackupBuffer(data: Buffer): Promise<Buffer> {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = deriveV3Key(salt);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(data), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([MAGIC_V3, salt, iv, tag, encrypted]);
}

export async function decryptBackup(data: Buffer): Promise<Buffer> {
  if (data.subarray(0, MAGIC_V3.length).equals(MAGIC_V3)) {
    const offset = MAGIC_V3.length;
    const salt = data.subarray(offset, offset + 16);
    const iv = data.subarray(offset + 16, offset + 28);
    const tag = data.subarray(offset + 28, offset + 44);
    const encrypted = data.subarray(offset + 44);
    const key = deriveV3Key(salt);
    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(encrypted), decipher.final()]);
  }

  if (data.subarray(0, MAGIC_V2.length).equals(MAGIC_V2)) {
    const offset = MAGIC_V2.length;
    const iv = data.subarray(offset, offset + 12);
    const tag = data.subarray(offset + 12, offset + 28);
    const encrypted = data.subarray(offset + 28);
    const decipher = crypto.createDecipheriv(ALGORITHM, legacyV2Key(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(encrypted), decipher.final()]);
  }

  throw new Error('Unsupported or legacy backup format.');
}

export async function readEncryptedBackupPayload(fileName: string): Promise<any> {
  const fp = getBackupPath(fileName);
  if (!fp) {
    throw new Error('فایل پشتیبان در سرور یافت نشد.');
  }
  const encrypted = fs.readFileSync(fp);
  const compressed = await decryptBackup(encrypted);
  const jsonBuf = await gunzip(compressed);
  return JSON.parse(jsonBuf.toString('utf8'));
}

export async function createBackup(reason = 'manual'): Promise<BackupRecord | null> {
  if (backupInProgress) return null;
  backupInProgress = true;
  try {
    ensureBackupDir();
    const createdAt = Date.now();
    const payload = {
      format: 'real-estate-consultant-backup',
      version: 3,
      reason,
      createdAt,
      database: await collectDatabase(),
      botFiles: await collectBotFiles(),
    };
    const compressed = await gzip(Buffer.from(JSON.stringify(payload), 'utf8'), { level: 6 });
    const encrypted = await encryptBackupBuffer(compressed);
    const safeReason = reason.replace(/[^a-zA-Z0-9_-]/g, '') || 'manual';
    const stamp = new Date(createdAt).toISOString().replace(/[:.]/g, '-');
    const fileName = `backup-${stamp}-${safeReason}.json.enc`;
    const tempPath = path.join(BACKUP_DIR, `.${fileName}.tmp`);
    const finalPath = path.join(BACKUP_DIR, fileName);
    fs.writeFileSync(tempPath, encrypted, { mode: 0o600 });
    fs.renameSync(tempPath, finalPath);

    if (getStorageDriver() === 's3') {
      await saveBuffer(`backups/${fileName}`, encrypted, 'application/octet-stream').catch((err) => {
        console.warn('Optional S3 backup archive failed:', err);
      });
    }

    return { fileName, createdAt, sizeBytes: encrypted.byteLength, encrypted: true };
  } catch (error) {
    console.error('Backup creation failed:', error);
    return null;
  } finally {
    backupInProgress = false;
  }
}

export function listBackups(): BackupRecord[] {
  ensureBackupDir();
  return fs
    .readdirSync(BACKUP_DIR)
    .filter((name) => /^backup-.*\.json\.enc$/.test(name))
    .map((fileName) => {
      const stat = fs.statSync(path.join(BACKUP_DIR, fileName));
      return { fileName, createdAt: stat.mtimeMs, sizeBytes: stat.size, encrypted: true };
    })
    .sort((a, b) => b.createdAt - a.createdAt);
}

export function getBackupPath(fileName: string): string | null {
  if (!/^backup-[A-Za-z0-9_.-]+\.json\.enc$/.test(fileName)) return null;
  const full = path.resolve(BACKUP_DIR, fileName);
  const root = path.resolve(BACKUP_DIR);
  if (!full.startsWith(root + path.sep)) return null;
  return fs.existsSync(full) ? full : null;
}

export function pruneBackups(retentionCount: number) {
  for (const backup of listBackups().slice(Math.max(1, retentionCount))) {
    try {
      fs.unlinkSync(path.join(BACKUP_DIR, backup.fileName));
    } catch (error) {
      console.warn('Could not prune backup', backup.fileName, error);
    }
  }
}

const backupPayloadSchema = z.object({
  format: z.string().optional(),
  version: z.number().optional(),
  createdAt: z.number().optional(),
  data: z.record(z.string(), z.array(z.record(z.string(), z.any()))).optional(),
  database: z.record(z.string(), z.array(z.record(z.string(), z.any()))).optional(),
});

const RESTORE_ORDER = [
  'areas',
  'customers',
  'properties',
  'propertyImages',
  'propertyMedia',
  'propertyRequests',
  'propertyShares',
  'contracts',
  'invoices',
  'payments',
  'accounts',
  'journalEntries',
  'cheques',
  'guarantees',
  'expenses',
  'messageLogs',
  'deletedItems',
  'correspondences',
  'tickets',
] as const;

export async function restoreDatabasePayload(
  rawPayload: unknown,
  actorUsername = 'System'
): Promise<{ restoredTables: string[]; safetyBackup: BackupRecord | null }> {
  const parsed = backupPayloadSchema.safeParse(rawPayload);
  if (!parsed.success) {
    throw new Error('ساختار فایل پشتیبان نامعتبر است.');
  }

  const sourceData = parsed.data.data || parsed.data.database;
  if (!sourceData || typeof sourceData !== 'object') {
    throw new Error('فایل پشتیبان فاقد بخش داده معتبر است.');
  }

  const recognizedTables = RESTORE_ORDER.filter((t) => Array.isArray(sourceData[t]));
  const hasSettings = Array.isArray(sourceData.settings) && sourceData.settings.length > 0;
  if (recognizedTables.length === 0 && !hasSettings) {
    throw new Error('هیچ جدول شناخته‌شده‌ای برای بازیابی در فایل وجود ندارد.');
  }

  // Always capture a pre-restore safety encrypted backup first
  const safetyBackup = await createBackup('pre-restore');

  await db.transaction(async (tx) => {
    for (const tableName of RESTORE_ORDER) {
      if (!Array.isArray(sourceData[tableName])) continue;
      const rows = sourceData[tableName];
      const tableSchema = BACKUP_TABLES[tableName];
      if (!tableSchema) continue;

      await tx.delete(tableSchema);
      if (rows.length > 0) {
        const sanitizedRows = rows.map((row) => {
          const copy = { ...row };
          return copy;
        });
        await tx.insert(tableSchema).values(sanitizedRows as any);
      }

      // Synchronize serial sequence after explicit-id restore
      const pgTableName = (tableSchema as any)[Symbol.for('drizzle:Name')];
      if (typeof pgTableName === 'string' && /^[a-z_]+$/.test(pgTableName)) {
        await tx.execute(
          sql.raw(
            `SELECT setval(pg_get_serial_sequence('"${pgTableName}"', 'id'), COALESCE((SELECT MAX(id) FROM "${pgTableName}"), 0) + 1, false);`
          )
        );
      }
    }

    if (hasSettings && Array.isArray(sourceData.settings)) {
      const sRow = sourceData.settings[0];
      const settingsData = sRow?.data && typeof sRow.data === 'object' ? sRow.data : sRow;
      if (settingsData && typeof settingsData === 'object') {
        await tx
          .insert(settings)
          .values({
            id: 1,
            agencyId: String(settingsData.agencyId || 'default_agency'),
            updatedAt: Date.now(),
            data: settingsData,
          })
          .onConflictDoUpdate({
            target: settings.id,
            set: {
              agencyId: String(settingsData.agencyId || 'default_agency'),
              updatedAt: Date.now(),
              data: settingsData,
            },
          });
      }
    }
  });

  invalidateSettingsCache();
  await addServerAuditLog(
    'restore',
    'backup',
    `Restored ${recognizedTables.length} tables from validated backup`,
    actorUsername
  );

  return { restoredTables: [...recognizedTables, ...(hasSettings ? ['settings'] : [])], safetyBackup };
}

export async function runScheduledBackup() {
  const config = await getBackupConfig();
  if (!config.enabled) return null;
  const result = await createBackup('scheduled');
  lastScheduledBackupAt = Date.now();
  pruneBackups(config.retentionCount);
  return result;
}

export async function runExitBackup() {
  const config = await getBackupConfig();
  if (!config.enabled || !config.backupOnExit) return null;
  const result = await createBackup('exit');
  pruneBackups(config.retentionCount);
  return result;
}

export async function startBackupScheduler() {
  stopBackupScheduler();
  const config = await getBackupConfig();
  if (!config.enabled) return;
  lastScheduledBackupAt = listBackups()[0]?.createdAt || 0;
  heartbeatTimer = setInterval(async () => {
    try {
      const current = await getBackupConfig();
      if (current.enabled && Date.now() - lastScheduledBackupAt >= current.intervalMinutes * 60_000) {
        await runScheduledBackup();
      }
    } catch (error) {
      console.warn('Backup scheduler heartbeat failed:', error);
    }
  }, 60_000);
  heartbeatTimer.unref?.();
  if (listBackups().length === 0) void createBackup('startup');
}

export function stopBackupScheduler() {
  if (heartbeatTimer) clearInterval(heartbeatTimer);
  heartbeatTimer = null;
}

export function backupDirectory() {
  ensureBackupDir();
  return BACKUP_DIR;
}

export function installBackupShutdownHooks() {
  const shutdown = async (signal: string) => {
    if (shutdownBackupStarted) return;
    shutdownBackupStarted = true;
    stopBackupScheduler();
    try {
      const result = await runExitBackup();
      if (result) console.log(`Backup created before ${signal}: ${result.fileName}`);
    } finally {
      process.exit(0);
    }
  };
  process.once('SIGINT', () => void shutdown('SIGINT'));
  process.once('SIGTERM', () => void shutdown('SIGTERM'));
}
