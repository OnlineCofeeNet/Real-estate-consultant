import { Router, type Response } from 'express';
import {
  authenticateUser,
  requireRole,
  type AuthenticatedRequest,
} from '../server/rbac.ts';
import {
  createBackup,
  listBackups,
  pruneBackups,
  getBackupConfig,
  readEncryptedBackupPayload,
  restoreDatabasePayload,
} from '../server/backup.ts';
import { addServerAuditLog } from '../server/audit.ts';
import { sanitizeSettingsForClient } from '../server/settingsStore.ts';

const router = Router();

router.use(authenticateUser, requireRole('admin'));

// List encrypted server backups & latest timestamp (never reads/writes unencrypted backup.json)
router.get('/', async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const backups = listBackups();
    const latest = backups[0] || null;
    res.json({
      success: true,
      createdAt: latest?.createdAt || null,
      latest,
      backups,
    });
  } catch (error) {
    console.error('[GET /api/backup error]:', error);
    res.status(500).json({ success: false, error: 'خطا در دریافت لیست نسخه‌های پشتیبان' });
  }
});

// Download decrypted latest (or named) encrypted server backup as clean JSON snapshot
router.get('/download/:fileName?', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const backups = listBackups();
    const targetName = req.params.fileName || backups[0]?.fileName;
    if (!targetName) {
      return res.status(404).json({ success: false, error: 'نسخه پشتیبانی روی سرور یافت نشد.' });
    }

    const payload = await readEncryptedBackupPayload(targetName);
    if (payload?.database?.settings && Array.isArray(payload.database.settings)) {
      payload.database.settings = payload.database.settings.map((row: any) =>
        row?.data ? { ...row, data: sanitizeSettingsForClient(row.data, req.user?.role) } : row
      );
    }

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `attachment; filename="${targetName.replace(/\.enc$/, '')}"`);
    res.json({
      format: payload.format || 'real-estate-consultant-backup',
      version: payload.version || 3,
      createdAt: payload.createdAt || Date.now(),
      data: payload.database || payload.data || {},
    });
  } catch (error) {
    console.error('[GET /api/backup/download error]:', error);
    res.status(500).json({ success: false, error: 'خطا در رمزگشایی نسخه پشتیبان' });
  }
});

// Create a new encrypted server-side backup
router.post('/', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const cfg = await getBackupConfig();
    const record = await createBackup('manual');
    if (!record) {
      return res.status(409).json({ success: false, error: 'فرآیند پشتیبان‌گیری هم‌اکنون در حال اجرا است.' });
    }
    pruneBackups(cfg.retentionCount);
    await addServerAuditLog('create', 'backup', `Created encrypted backup ${record.fileName}`, req.user?.username);
    res.json({
      success: true,
      createdAt: record.createdAt,
      record,
    });
  } catch (error) {
    console.error('[POST /api/backup error]:', error);
    res.status(500).json({ success: false, error: 'خطا در ایجاد نسخه پشتیبان رمزنگاری‌شده' });
  }
});

// Transactional validated restore (with automatic pre-restore safety snapshot)
router.post('/restore', async (req: AuthenticatedRequest, res: Response) => {
  try {
    let payloadToRestore = req.body;
    if (req.body?.useLatestServerBackup === true) {
      const backups = listBackups();
      const targetName = req.body?.fileName || backups[0]?.fileName;
      if (!targetName) {
        return res.status(404).json({ success: false, error: 'هیچ نسخه پشتیبان رمزنگاری‌شده‌ای روی سرور وجود ندارد.' });
      }
      payloadToRestore = await readEncryptedBackupPayload(targetName);
    }

    const result = await restoreDatabasePayload(payloadToRestore, req.user?.username || 'admin');
    res.json({
      success: true,
      restoredTables: result.restoredTables,
      safetyBackup: result.safetyBackup,
    });
  } catch (error: any) {
    console.error('[POST /api/backup/restore error]:', error);
    res.status(400).json({
      success: false,
      error: error?.message || 'خطا در بازیابی تراکنشی پایگاه داده',
    });
  }
});

export default router;
