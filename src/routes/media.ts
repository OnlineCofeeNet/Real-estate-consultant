import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { randomUUID } from 'crypto';
import { z } from 'zod';
import { db } from '../db/index.ts';
import { propertyMedia } from '../db/schema.ts';
import { eq, sql } from 'drizzle-orm';
import {
  getLocalRoot,
  localFilePath,
  makeObjectKey,
  saveBuffer,
  saveLocalFile,
  deleteByKeyOrUrl,
  getQuotaBytes,
  getStorageDriver,
} from '../server/storage.ts';
import { compressImage, generateVideoThumbnail } from '../server/mediaProcessing.ts';
import { authenticateUser, requirePermission } from '../server/rbac.ts';

const router = Router();
const positiveIntParam = z.coerce.number().int().positive();

const propertyUploadsDir = getLocalRoot();
fs.mkdirSync(propertyUploadsDir, { recursive: true });

const ALLOWED_IMAGE = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const ALLOWED_VIDEO = new Set(['video/mp4', 'video/webm', 'video/quicktime']);
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_VIDEO_BYTES = 80 * 1024 * 1024;

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, propertyUploadsDir),
  filename: (_req, _file, cb) => {
    cb(null, `${Date.now()}-${randomUUID()}.upload`);
  },
});

function mediaKind(mime: string): 'image' | 'video' | null {
  if (ALLOWED_IMAGE.has(mime)) return 'image';
  if (ALLOWED_VIDEO.has(mime)) return 'video';
  return null;
}

export interface DetectedMedia {
  kind: 'image' | 'video';
  mime: string;
  ext: string;
}

export function detectMediaFromBuffer(buf: Buffer): DetectedMedia | null {
  if (!buf || buf.length < 12) return null;

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { kind: 'image', mime: 'image/jpeg', ext: '.jpg' };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { kind: 'image', mime: 'image/png', ext: '.png' };
  }
  // GIF: GIF87a / GIF89a
  const gifSig = buf.subarray(0, 6).toString('ascii');
  if (gifSig === 'GIF87a' || gifSig === 'GIF89a') {
    return { kind: 'image', mime: 'image/gif', ext: '.gif' };
  }
  // WebP: RIFF....WEBP
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') {
    return { kind: 'image', mime: 'image/webp', ext: '.webp' };
  }
  // WebM / Matroska EBML header: 1A 45 DF A3
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
    return { kind: 'video', mime: 'video/webm', ext: '.webm' };
  }
  // ISO Base Media File Format (MP4 / QuickTime MOV): 'ftyp' at offset 4
  if (buf.subarray(4, 8).toString('ascii') === 'ftyp') {
    const brand = buf.subarray(8, 12).toString('ascii');
    if (brand === 'qt  ') {
      return { kind: 'video', mime: 'video/quicktime', ext: '.mov' };
    }
    return { kind: 'video', mime: 'video/mp4', ext: '.mp4' };
  }

  return null;
}

function detectMediaMagic(filePath: string): DetectedMedia | null {
  const fd = fs.openSync(filePath, 'r');
  try {
    const header = Buffer.alloc(32);
    const bytesRead = fs.readSync(fd, header, 0, 32, 0);
    return detectMediaFromBuffer(header.subarray(0, bytesRead));
  } finally {
    fs.closeSync(fd);
  }
}

const upload = multer({
  storage,
  limits: { fileSize: MAX_VIDEO_BYTES, files: 12 },
  fileFilter: (_req, file, cb) => {
    if (mediaKind(file.mimetype)) cb(null, true);
    else cb(new Error('نوع فایل مجاز نیست. فقط عکس (jpg/png/webp/gif) و فیلم (mp4/webm/mov)'));
  },
});

async function getUsedBytes(): Promise<number> {
  try {
    const result = await db
      .select({ total: sql<number>`coalesce(sum(${propertyMedia.sizeBytes}), 0)` })
      .from(propertyMedia);
    return Number(result[0]?.total || 0);
  } catch {
    return 0;
  }
}

router.use(authenticateUser, requirePermission('properties'));

/** وضعیت فضای ذخیره‌سازی آژانس */
router.get('/quota', async (_req, res) => {
  try {
    const used = await getUsedBytes();
    const quota = getQuotaBytes();
    res.json({
      usedBytes: used,
      quotaBytes: quota,
      remainingBytes: Math.max(0, quota - used),
      usedPercent: quota > 0 ? Math.min(100, Math.round((used / quota) * 1000) / 10) : 0,
      driver: getStorageDriver(),
    });
  } catch (e) {
    console.error('[media quota error]:', e);
    res.status(500).json({ error: 'خطا در بررسی ظرفیت ذخیره‌سازی' });
  }
});

/** سرو امن فایل محلی با جلوگیری از اجرای اسکریپت یا MIME sniffing */
router.get('/file/:filename', (req, res) => {
  const fp = localFilePath(req.params.filename);
  if (!fp) return res.status(404).json({ error: 'فایل یافت نشد' });
  const safeName = path.basename(fp).replace(/[^a-zA-Z0-9._-]/g, '_');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
  res.sendFile(fp);
});

/** آپلود چند فایل */
router.post('/upload', upload.array('files', 12), async (req, res) => {
  const files = (req.files as Express.Multer.File[]) || [];
  try {
    const propParsed = positiveIntParam.safeParse(req.body?.propertyId);
    if (!propParsed.success) {
      for (const f of files) {
        try { fs.unlinkSync(f.path); } catch {}
      }
      return res.status(400).json({ error: 'شناسه ملک معتبر الزامی است' });
    }
    const propertyId = propParsed.data;

    if (files.length === 0) {
      return res.status(400).json({ error: 'هیچ فایلی ارسال نشده است' });
    }

    const used = await getUsedBytes();
    const quota = getQuotaBytes();
    const incoming = files.reduce((s, f) => s + f.size, 0);
    if (used + incoming > quota) {
      for (const f of files) {
        try { fs.unlinkSync(f.path); } catch {}
      }
      const remainMb = Math.max(0, (quota - used) / (1024 * 1024));
      return res.status(413).json({
        error: `ظرفیت ذخیره آژانس پر است. باقی‌مانده حدود ${remainMb.toFixed(1)} مگابایت`,
        usedBytes: used,
        quotaBytes: quota,
      });
    }

    const created: any[] = [];

    for (const file of files) {
      const detected = detectMediaMagic(file.path);
      const kind = mediaKind(file.mimetype);
      if (!detected || !kind || detected.kind !== kind) {
        for (const f of files) {
          try { fs.unlinkSync(f.path); } catch {}
        }
        return res.status(400).json({ error: 'محتوای واقعی فایل با فرمت مجاز عکس یا ویدیو مطابقت ندارد.' });
      }

      if (detected.kind === 'image' && file.size > MAX_IMAGE_BYTES) {
        try { fs.unlinkSync(file.path); } catch {}
        return res.status(400).json({ error: `حجم عکس نباید بیشتر از ${MAX_IMAGE_BYTES / (1024 * 1024)}MB باشد` });
      }
      if (detected.kind === 'video' && file.size > MAX_VIDEO_BYTES) {
        try { fs.unlinkSync(file.path); } catch {}
        return res.status(400).json({ error: `حجم فیلم نباید بیشتر از ${MAX_VIDEO_BYTES / (1024 * 1024)}MB باشد` });
      }

      let finalUrl = '';
      let finalSize = file.size;
      let finalMime = detected.mime;
      let width: number | undefined;
      let height: number | undefined;
      let thumbnailUrl: string | undefined;
      let objectKey = '';

      if (detected.kind === 'image') {
        const processed = await compressImage(file.path, detected.mime);
        objectKey = makeObjectKey(`${randomUUID()}${processed.ext}`);
        const saved = await saveBuffer(objectKey, processed.buffer, processed.mimeType);
        finalUrl = saved.url;
        finalSize = saved.size;
        finalMime = processed.mimeType;
        width = processed.width;
        height = processed.height;
        try { fs.unlinkSync(file.path); } catch {}
      } else {
        objectKey = makeObjectKey(`${randomUUID()}${detected.ext}`);
        const saved = await saveLocalFile(objectKey, file.path, detected.mime);
        finalUrl = saved.url;
        finalSize = saved.size;

        const thumb = await generateVideoThumbnail(file.path);
        if (thumb) thumbnailUrl = thumb.url;

        try { fs.unlinkSync(file.path); } catch {}
      }

      const rows = await db.insert(propertyMedia).values({
        propertyId,
        type: kind,
        url: finalUrl,
        thumbnailUrl,
        mimeType: finalMime,
        sizeBytes: finalSize,
        originalName: file.originalname,
        width,
        height,
        isPrimary: false,
        sortOrder: 0,
        createdAt: Date.now(),
      }).returning();

      created.push(rows[0]);
    }

    const usedAfter = await getUsedBytes();
    res.json({
      success: true,
      items: created,
      storage: {
        usedBytes: usedAfter,
        quotaBytes: quota,
        remainingBytes: Math.max(0, quota - usedAfter),
        driver: getStorageDriver(),
      },
    });
  } catch (e) {
    console.error('[media upload error]:', e);
    for (const f of files) {
      try { fs.unlinkSync(f.path); } catch {}
    }
    res.status(500).json({ error: 'خطا در آپلود فایل رسانه' });
  }
});

router.get('/property/:propertyId', async (req, res) => {
  const idParsed = positiveIntParam.safeParse(req.params.propertyId);
  if (!idParsed.success) {
    return res.status(400).json({ error: 'شناسه ملک نامعتبر است' });
  }
  try {
    const rows = await db.select().from(propertyMedia).where(eq(propertyMedia.propertyId, idParsed.data));
    rows.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || ((a.id ?? 0) - (b.id ?? 0)));
    res.json(rows);
  } catch (e) {
    console.error('[media list error]:', e);
    res.status(500).json({ error: 'خطا در دریافت لیست رسانه‌ها' });
  }
});

router.patch('/:id/primary', async (req, res) => {
  const idParsed = positiveIntParam.safeParse(req.params.id);
  if (!idParsed.success) {
    return res.status(400).json({ error: 'شناسه رسانه نامعتبر است' });
  }
  try {
    const id = idParsed.data;
    const rows = await db.select().from(propertyMedia).where(eq(propertyMedia.id, id));
    const item = rows[0];
    if (!item) return res.status(404).json({ error: 'یافت نشد' });

    const all = await db.select().from(propertyMedia).where(eq(propertyMedia.propertyId, item.propertyId));
    for (const m of all) {
      if (m.isPrimary && m.id !== id) {
        await db.update(propertyMedia).set({ isPrimary: false }).where(eq(propertyMedia.id, m.id));
      }
    }
    await db.update(propertyMedia).set({ isPrimary: true }).where(eq(propertyMedia.id, id));
    res.json({ success: true });
  } catch (e) {
    console.error('[media primary error]:', e);
    res.status(500).json({ error: 'خطا در بروزرسانی تصویر اصلی' });
  }
});

router.delete('/:id', async (req, res) => {
  const idParsed = positiveIntParam.safeParse(req.params.id);
  if (!idParsed.success) {
    return res.status(400).json({ error: 'شناسه رسانه نامعتبر است' });
  }
  try {
    const id = idParsed.data;
    const rows = await db.select().from(propertyMedia).where(eq(propertyMedia.id, id));
    const item = rows[0];
    if (!item) return res.status(404).json({ error: 'یافت نشد' });

    await db.delete(propertyMedia).where(eq(propertyMedia.id, id));

    if (item.url) await deleteByKeyOrUrl(item.url);
    if (item.thumbnailUrl) await deleteByKeyOrUrl(item.thumbnailUrl);

    res.json({ success: true });
  } catch (e) {
    console.error('[media delete error]:', e);
    res.status(500).json({ error: 'خطا در حذف رسانه' });
  }
});

export default router;
