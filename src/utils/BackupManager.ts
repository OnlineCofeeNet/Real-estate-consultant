import axios from 'axios';
import { db, invalidateDbTables } from '../db/db';
import { hasActiveSession } from '../services/auth';

let timer: ReturnType<typeof setInterval> | null = null;
let lastAutoBackupAt = 0;
const AUTO_BACKUP_COOLDOWN_MS = 5 * 60 * 1000;

export const createBackupData = async () => {
  try {
    const res = await axios.get('/api/backup/download');
    if (res.data?.data) {
      return res.data;
    }
  } catch {
    // Fallback to serialized table reads when download endpoint isn't available
  }

  const data: Record<string, unknown> = {};
  for (const table of db.tables) {
    data[table.name] = await table.toArray();
  }
  return { format: 'real-estate-consultant-pg-backup', version: 3, createdAt: Date.now(), data };
};

export const restoreFromBackupData = async (payload: any) => {
  if (!payload?.data || typeof payload.data !== 'object') {
    throw new Error('نسخه پشتیبان نامعتبر است');
  }
  const res = await axios.post('/api/backup/restore', { backup: payload });
  if (!res.data?.success) {
    throw new Error(res.data?.error || 'خطا در بازیابی تراکنشی نسخه پشتیبان');
  }
  invalidateDbTables();
  return res.data;
};

export const doAutoBackup = async (force = false) => {
  if (!hasActiveSession()) return;
  const now = Date.now();
  if (!force && now - lastAutoBackupAt < AUTO_BACKUP_COOLDOWN_MS) {
    return;
  }
  lastAutoBackupAt = now;
  try {
    await axios.post('/api/backup', { reason: 'auto' }).catch(() => {});
  } catch (e) {
    console.warn('Server auto-backup skipped:', e);
  }
};

export const checkAndRestoreAutoBackup = async () => {
  // Data lives durably in PostgreSQL; no browser IndexedDB recovery needed on load.
  return;
};

export const startAutoBackupScheduler = () => {
  if (timer) clearInterval(timer);
  const tick = async () => {
    try {
      if (!hasActiveSession()) return;
      const settings: any = await db.settings.get(1);
      const cfg = settings?.backupSettings || {};
      if (cfg.enabled === false) return;
      const minutes = Math.max(5, Math.min(1440, Number(cfg.intervalMinutes) || 30));
      await doAutoBackup(true);
      if (timer) {
        clearInterval(timer);
        timer = setInterval(tick, minutes * 60000);
      }
    } catch (e) {
      console.warn('Auto-backup scheduler notice:', e);
    }
  };
  timer = setInterval(tick, 30 * 60000);
};

export const stopAutoBackupScheduler = () => {
  if (timer) clearInterval(timer);
  timer = null;
};
