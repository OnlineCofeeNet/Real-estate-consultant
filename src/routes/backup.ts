import { Router, type Response } from 'express';
import { authenticateUser, requireRole, type AuthenticatedRequest } from '../server/rbac.ts';
import { collectDatabasePayload, encryptBackupBuffer, decryptBackup, restoreDatabasePayload } from '../server/backup.ts';
import { addServerAuditLog } from '../server/audit.ts';

const router = Router();

router.get('/download', authenticateUser, requireRole('admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const payload = await collectDatabasePayload();
    const jsonBuf = Buffer.from(JSON.stringify(payload), 'utf8');
    const encrypted = await encryptBackupBuffer(jsonBuf);

    await addServerAuditLog('backup_download', 'backup', 'دانلود فایل پشتیبان رمزنگاری‌شده سیستم', req.user?.username);

    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="faraz-backup-${Date.now()}.enc"`);
    return res.send(encrypted);
  } catch (err: any) {
    await addServerAuditLog('backup_download_error', 'backup', `خطا در تهیه پشتیبان: ${err.message}`, req.user?.username);
    return res.status(500).json({ success: false, error: 'خطا در تولید فایل پشتیبان.' });
  }
});

router.post('/restore', authenticateUser, requireRole('developer'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const rawBuffer = req.body;
    if (!Buffer.isBuffer(rawBuffer) && !Array.isArray(rawBuffer)) {
      return res.status(400).json({ success: false, error: 'داده‌های پشتیبان نامعتبر است.' });
    }

    const buf = Buffer.isBuffer(rawBuffer) ? rawBuffer : Buffer.from(rawBuffer);
    const decrypted = await decryptBackup(buf);
    const jsonParsed = JSON.parse(decrypted.toString('utf8'));

    await restoreDatabasePayload(jsonParsed, req.user?.username);
    return res.json({ success: true, message: 'بازیابی دیتابیس با موفقیت انجام شد.' });
  } catch (err: any) {
    await addServerAuditLog('backup_restore_error', 'backup', `خطا در بازنشانی پشتیبان: ${err.message}`, req.user?.username);
    return res.status(500).json({ success: false, error: `خطا در بازنشانی پشتیبان: ${err.message}` });
  }
});

export default router;
