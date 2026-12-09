import { Router } from 'express';
import axios from 'axios';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  customers,
  properties,
  propertyRequests,
  propertyShares,
} from '../db/schema.ts';
import { rankMatches, buildPublicPropertyMessage, scorePropertyAgainstRequest } from '../services/matching.ts';
import type { Property, PropertyRequest } from '../types.ts';
import { authenticateUser, requirePermission } from '../server/rbac.ts';
import { getServerSettings } from '../server/settingsStore.ts';

const router = Router();
const positiveIntParam = z.coerce.number().int().positive();

router.use(authenticateUser, requirePermission('properties'));

const matchingRequestSchema = z.object({
  customerId: z.coerce.number().int().positive(),
  title: z.string().max(200).optional(),
  transactionType: z.string().trim().min(1).max(60),
  propertyType: z.string().max(80).optional(),
  status: z.string().max(40).optional(),
  minPrice: z.coerce.number().min(0).optional(),
  maxPrice: z.coerce.number().min(0).optional(),
  minDeposit: z.coerce.number().min(0).optional(),
  maxDeposit: z.coerce.number().min(0).optional(),
  minRent: z.coerce.number().min(0).optional(),
  maxRent: z.coerce.number().min(0).optional(),
  minArea: z.coerce.number().min(0).optional(),
  maxArea: z.coerce.number().min(0).optional(),
  minBedrooms: z.coerce.number().int().min(0).optional(),
  maxBedrooms: z.coerce.number().int().min(0).optional(),
  areaId: z.string().max(120).optional(),
  preferredAreas: z.array(z.string()).optional(),
  preferredNeighborhoods: z.array(z.string()).optional(),
  features: z.array(z.string()).optional(),
  description: z.string().max(4000).optional(),
  notes: z.string().max(4000).optional(),
  assignedAgentId: z.string().max(120).optional(),
}).strip();

function mapRequest(row: any): PropertyRequest {
  return {
    id: row.id,
    customerId: row.customerId,
    title: row.title ?? undefined,
    transactionType: row.transactionType,
    propertyType: row.propertyType ?? undefined,
    status: row.status,
    minPrice: row.minPrice ?? undefined,
    maxPrice: row.maxPrice ?? undefined,
    minDeposit: row.minDeposit ?? undefined,
    maxDeposit: row.maxDeposit ?? undefined,
    minRent: row.minRent ?? undefined,
    maxRent: row.maxRent ?? undefined,
    minArea: row.minArea ?? undefined,
    maxArea: row.maxArea ?? undefined,
    minBedrooms: row.minBedrooms ?? undefined,
    maxBedrooms: row.maxBedrooms ?? undefined,
    areaId: row.areaId ?? undefined,
    preferredAreas: row.preferredAreas ?? undefined,
    features: row.features ?? undefined,
    description: row.description ?? undefined,
    notes: row.notes ?? undefined,
    assignedAgentId: row.assignedAgentId ?? undefined,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt ?? undefined,
    expiresAt: row.expiresAt ?? undefined,
  };
}

router.get('/requests', async (_req, res) => {
  try {
    const rows = await db.select().from(propertyRequests);
    res.json(rows.map(mapRequest));
  } catch (e) {
    console.error('[matching GET /requests]:', e);
    res.status(500).json({ error: 'خطا در دریافت لیست تقاضاها' });
  }
});

router.post('/requests', async (req, res) => {
  const parsed = matchingRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'اطلاعات درخواست ملکی نامعتبر است.' });
  }
  try {
    const now = Date.now();
    const result = await db.insert(propertyRequests).values({
      ...parsed.data,
      status: parsed.data.status || 'open',
      createdAt: now,
      updatedAt: now,
    } as any).returning();
    res.json(mapRequest(result[0]));
  } catch (e) {
    console.error('[matching POST /requests]:', e);
    res.status(500).json({ error: 'خطا در ثبت درخواست ملکی' });
  }
});

router.put('/requests/:id', async (req, res) => {
  const idParsed = positiveIntParam.safeParse(req.params.id);
  if (!idParsed.success) return res.status(400).json({ error: 'شناسه درخواست نامعتبر است.' });
  const parsed = matchingRequestSchema.partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'اطلاعات ارسالی نامعتبر است.' });
  try {
    await db.update(propertyRequests)
      .set({ ...parsed.data, updatedAt: Date.now() } as any)
      .where(eq(propertyRequests.id, idParsed.data));
    res.json({ success: true });
  } catch (e) {
    console.error('[matching PUT /requests/:id]:', e);
    res.status(500).json({ error: 'خطا در بروزرسانی درخواست' });
  }
});

router.delete('/requests/:id', async (req, res) => {
  const idParsed = positiveIntParam.safeParse(req.params.id);
  if (!idParsed.success) return res.status(400).json({ error: 'شناسه درخواست نامعتبر است.' });
  try {
    await db.delete(propertyRequests).where(eq(propertyRequests.id, idParsed.data));
    res.json({ success: true });
  } catch (e) {
    console.error('[matching DELETE /requests/:id]:', e);
    res.status(500).json({ error: 'خطا در حذف درخواست' });
  }
});

router.get('/requests/:id/matches', async (req, res) => {
  const idParsed = positiveIntParam.safeParse(req.params.id);
  if (!idParsed.success) return res.status(400).json({ error: 'شناسه درخواست نامعتبر است.' });
  try {
    const id = idParsed.data;
    const minScore = parseInt(String(req.query.minScore || '35'), 10);
    const reqRows = await db.select().from(propertyRequests).where(eq(propertyRequests.id, id));
    const request = reqRows[0];
    if (!request) return res.status(404).json({ error: 'درخواست یافت نشد' });

    const allProps = await db.select().from(properties);
    const mappedProps = allProps as unknown as Property[];
    const matches = rankMatches(mappedProps, mapRequest(request), minScore);

    res.json({
      request: mapRequest(request),
      matches: matches.map((m) => ({
        property: m.property,
        score: m.score,
        tier: m.tier,
        reasons: m.reasons,
        breakdown: m.breakdown,
      })),
    });
  } catch (e) {
    console.error('[matching GET /requests/:id/matches]:', e);
    res.status(500).json({ error: 'خطا در محاسبه تطبیق املاک' });
  }
});

router.get('/properties/:propertyId/matches', async (req, res) => {
  const idParsed = positiveIntParam.safeParse(req.params.propertyId);
  if (!idParsed.success) return res.status(400).json({ error: 'شناسه ملک نامعتبر است.' });
  try {
    const propertyId = idParsed.data;
    const minScore = parseInt(String(req.query.minScore || '35'), 10);
    const propRows = await db.select().from(properties).where(eq(properties.id, propertyId));
    const property = propRows[0] as unknown as Property;
    if (!property) return res.status(404).json({ error: 'فایل یافت نشد' });

    const reqs = await db.select().from(propertyRequests);
    const openReqs = reqs.filter((r) => r.status === 'open' || r.status === 'matched');

    const results = openReqs
      .map((r) => {
        const mapped = mapRequest(r);
        const ranked = rankMatches([property], mapped, minScore);
        return ranked[0]
          ? {
              request: mapped,
              score: ranked[0].score,
              tier: ranked[0].tier,
              reasons: ranked[0].reasons,
              breakdown: ranked[0].breakdown,
            }
          : null;
      })
      .filter(Boolean)
      .sort((a: any, b: any) => b.score - a.score);

    res.json({ property, matches: results });
  } catch (e) {
    console.error('[matching GET /properties/:id/matches]:', e);
    res.status(500).json({ error: 'خطا در تطبیق متقاضیان' });
  }
});

router.post('/auto-match/:propertyId', async (req, res) => {
  const idParsed = positiveIntParam.safeParse(req.params.propertyId);
  if (!idParsed.success) return res.status(400).json({ error: 'شناسه ملک نامعتبر است.' });
  try {
    const propertyId = idParsed.data;
    const minScore = parseInt(String(req.body?.minScore ?? req.query.minScore ?? '50'), 10);
    const markMatchedScore = parseInt(String(req.body?.markMatchedScore ?? '70'), 10);

    const propRows = await db.select().from(properties).where(eq(properties.id, propertyId));
    const property = propRows[0] as unknown as Property;
    if (!property) return res.status(404).json({ error: 'فایل یافت نشد' });

    const reqs = await db.select().from(propertyRequests);
    const openReqs = reqs.filter((r) => r.status === 'open' || r.status === 'matched');

    const matches: any[] = [];
    let marked = 0;

    for (const r of openReqs) {
      const mapped = mapRequest(r);
      const result = scorePropertyAgainstRequest(property, mapped);
      if (result.score < minScore || result.tier === 'none') continue;

      matches.push({
        request: mapped,
        score: result.score,
        tier: result.tier,
        reasons: result.reasons,
        breakdown: result.breakdown,
      });

      if (result.score >= markMatchedScore && r.status === 'open' && r.id != null) {
        await db.update(propertyRequests)
          .set({ status: 'matched', updatedAt: Date.now() })
          .where(eq(propertyRequests.id, r.id));
        marked += 1;
      }
    }

    matches.sort((a, b) => b.score - a.score);

    res.json({
      propertyId,
      count: matches.length,
      markedMatched: marked,
      matches,
    });
  } catch (e) {
    console.error('[matching auto-match error]:', e);
    res.status(500).json({ error: 'خطا در تطبیق خودکار ملک' });
  }
});

const shareSchema = z.object({
  propertyId: z.coerce.number().int().positive(),
  customerId: z.coerce.number().int().positive(),
  requestId: z.coerce.number().int().positive().nullable().optional(),
  preferredChannel: z.enum(['telegram', 'bale', 'rubika', 'sms']).optional(),
  matchScore: z.coerce.number().int().min(0).max(100).optional(),
});

router.post('/share', async (req, res) => {
  const parsed = shareSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'شناسه ملک و مشتری معتبر الزامی است' });
  }
  const { propertyId, customerId, requestId, preferredChannel, matchScore } = parsed.data;

  try {
    const propRows = await db.select().from(properties).where(eq(properties.id, propertyId));
    const property = propRows[0] as unknown as Property;
    if (!property) return res.status(404).json({ error: 'فایل یافت نشد' });

    const custRows = await db.select().from(customers).where(eq(customers.id, customerId));
    const customer = custRows[0];
    if (!customer) return res.status(404).json({ error: 'مشتری یافت نشد' });

    const agency = await getServerSettings();
    const botLink =
      agency.telegramAgencyId
        ? `https://t.me/${String(agency.telegramAgencyId).replace(/^@/, '')}`
        : agency.baleAgencyId
          ? `https://ble.ir/${String(agency.baleAgencyId).replace(/^@/, '')}`
          : undefined;

    const message = buildPublicPropertyMessage(property, {
      name: agency.agencyName,
      phone: agency.phone1,
      botLink,
    });

    type Channel = 'telegram' | 'bale' | 'rubika' | 'sms';
    let channel: Channel = 'sms';
    let chatId: string | undefined;

    if (preferredChannel === 'sms') {
      channel = 'sms';
    } else if (customer.telegramId || customer.messengerId) {
      channel = 'telegram';
      chatId = customer.telegramId || customer.messengerId || undefined;
    } else if (customer.baleId) {
      channel = 'bale';
      chatId = customer.baleId;
    } else if (customer.rubikaId) {
      channel = 'rubika';
      chatId = customer.rubikaId;
    } else {
      channel = 'sms';
    }

    const forwardHeaders: Record<string, string> = {};
    if (req.headers.cookie) forwardHeaders.cookie = req.headers.cookie;
    const csrfHeader = req.headers['x-csrf-token'] || req.cookies?.amlak_csrf;
    if (csrfHeader) forwardHeaders['x-csrf-token'] = String(csrfHeader);

    let status: 'sent' | 'failed' = 'failed';
    let errorDetail = '';

    try {
      if (channel === 'sms') {
        const smsText = botLink
          ? `${message}\n\nبرای دریافت فایل‌های بیشتر در ربات عضو شوید:\n${botLink}`
          : message;

        await axios.post(
          'http://127.0.0.1:3000/api/bot/send-sms',
          {
            phone: customer.phone,
            message: smsText,
            customerName: customer.fullName,
          },
          { timeout: 20000, headers: forwardHeaders },
        );
        status = 'sent';
      } else {
        await axios.post(
          'http://127.0.0.1:3000/api/send-message',
          {
            platform: channel,
            chatId,
            text: message,
            phone: customer.phone,
            customerName: customer.fullName,
          },
          { timeout: 20000, headers: forwardHeaders },
        );
        status = 'sent';
      }
    } catch (err: any) {
      errorDetail = err?.response?.data?.error || 'ارسال ناموفق';

      if (channel !== 'sms' && customer.phone) {
        try {
          const smsText = botLink
            ? `${message}\n\nعضویت در ربات:\n${botLink}`
            : message;
          await axios.post(
            'http://127.0.0.1:3000/api/bot/send-sms',
            {
              phone: customer.phone,
              message: smsText,
              customerName: customer.fullName,
            },
            { timeout: 20000, headers: forwardHeaders },
          );
          channel = 'sms';
          status = 'sent';
          errorDetail = '';
        } catch (e2: any) {
          errorDetail = e2?.response?.data?.error || errorDetail;
        }
      }
    }

    const shareRows = await db.insert(propertyShares).values({
      propertyId,
      customerId,
      requestId: requestId || null,
      channel,
      message,
      status,
      matchScore: matchScore ?? null,
      createdAt: Date.now(),
    }).returning();

    if (status === 'sent') {
      res.json({ success: true, channel, share: shareRows[0], preview: message });
    } else {
      res.status(502).json({ success: false, channel, error: errorDetail || 'ارسال انجام نشد', preview: message });
    }
  } catch (e) {
    console.error('[matching share error]:', e);
    res.status(500).json({ error: 'خطا در ارسال پیشنهاد ملک' });
  }
});

router.get('/shares', async (_req, res) => {
  try {
    const rows = await db.select().from(propertyShares);
    res.json(rows);
  } catch (e) {
    console.error('[matching GET /shares]:', e);
    res.status(500).json({ error: 'خطا در دریافت تاریخچه اشتراک‌گذاری' });
  }
});

export default router;
