import { Router, type Response } from 'express';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import { authenticateUser, type AuthenticatedRequest } from '../server/rbac.ts';
import { localFilePath } from '../server/storage.ts';

const router = Router();
const upload = multer({
  limits: { fileSize: 5 * 1024 * 1024, files: 5 },
});

export function detectMediaFromBuffer(buffer: Buffer): { kind: string; mime: string; ext: string } | null {
  if (!buffer || buffer.length < 4) return null;
  // PNG magic bytes
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return { kind: 'image', mime: 'image/png', ext: '.png' };
  }
  // JPEG magic bytes
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { kind: 'image', mime: 'image/jpeg', ext: '.jpg' };
  }
  // WebP magic bytes
  if (buffer.length >= 12 && buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP') {
    return { kind: 'image', mime: 'image/webp', ext: '.webp' };
  }
  return null;
}

router.post('/upload', authenticateUser, upload.array('files', 5), async (req: AuthenticatedRequest, res: Response) => {
  const files = (req.files as Express.Multer.File[]) || [];
  const uploadsDir = path.join(process.cwd(), 'uploads', 'properties');
  fs.mkdirSync(uploadsDir, { recursive: true });

  const savedFilenames: string[] = [];
  try {
    for (const file of files) {
      const detected = detectMediaFromBuffer(file.buffer);
      if (!detected) {
        throw new Error('فایل بارگذاری‌شده معتبر نیست یا فرمت آن پشتیبانی نمی‌شود (Magic Byte Mismatch).');
      }
      const filename = `prop-${Date.now()}-${Math.random().toString(36).substring(2, 8)}${detected.ext}`;
      const fullPath = path.join(uploadsDir, filename);
      fs.writeFileSync(fullPath, file.buffer);
      savedFilenames.push(fullPath);
    }

    return res.json({ success: true, message: 'فایل‌ها با موفقیت بارگذاری شدند.', count: files.length });
  } catch (err: any) {
    // Atomic rollback: delete any written files in this request
    for (const p of savedFilenames) {
      try {
        if (fs.existsSync(p)) fs.unlinkSync(p);
      } catch {}
    }
    return res.status(400).json({ success: false, error: err.message || 'خطا در بارگذاری فایل.' });
  }
});

router.get('/file/:filename', authenticateUser, (req, res) => {
  const targetPath = localFilePath(req.params.filename);
  if (!targetPath || !fs.existsSync(targetPath)) {
    return res.status(404).json({ success: false, error: 'فایل یافت نشد.' });
  }

  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Disposition', `attachment; filename="${path.basename(targetPath)}"`);
  return res.sendFile(targetPath);
});

export default router;
