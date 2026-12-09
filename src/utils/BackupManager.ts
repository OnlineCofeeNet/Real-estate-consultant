import axios from 'axios';
import { db, invalidateDbTables } from '../db/db';
import { hasActiveSession } from '../services/auth';

let timer: ReturnType<typeof setInterval> | null = null;

export const createBackupData = async () => {
  try {
    const res = await axios.get('/api/backup/snapshot');
    if (res.data?.data) {
      return res.data;
    }
  } catch {
    // Fallback to client table serialization when snapshot endpoint isn't used (e.g. non-admin read)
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
  for (const table of db.tables) {
    const rows = payload.data[table.name];
    if (!Array.isArray(rows)) continue;
    await table.clear();
    if (rows.length > 0) {
      await table.bulkAdd(rows);
    }
  }
  invalidateDbTables();
};

export const doAutoBackup = async () => {
  if (!hasActiveSession()) return;
  try {
    const snapshot = await createBackupData();
    await axios.post('/api/backup', snapshot).catch(() => {});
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
      const minutes = Math.max(1, Math.min(1440, Number(cfg.intervalMinutes) || 30));
      await doAutoBackup();
      if (timer) {
        clearInterval(timer);
        timer = setInterval(tick, minutes * 60000);
      }
    } catch (e) {
      console.warn('Auto-backup scheduler notice:', e);
    }
  };
  void tick();
};

export const stopAutoBackupScheduler = () => {
  if (timer) clearInterval(timer);
  timer = null;
};
