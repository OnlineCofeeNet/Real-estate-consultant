import { Router, type Response } from 'express';
import { randomBytes, createHmac } from 'node:crypto';
import { authenticateUser, requirePermission, type AuthenticatedRequest } from '../server/rbac.ts';
import { db } from '../db/index.ts';
import { paymentQuotes } from '../db/schema.ts';
import { eq } from 'drizzle-orm';
import { getAuthSecret } from '../server/crypto.ts';

const router = Router();

function signQuote(quoteId: string, dealType: string, amount: number): string {
  return createHmac('sha256', getAuthSecret()).update(`${quoteId}:${dealType}:${amount}`).digest('hex');
}

router.post('/calculate-invoice', authenticateUser, requirePermission('finance'), async (req: AuthenticatedRequest, res: Response) => {
  const { dealType = 'sale', price = 0, vatRate = 10, commissionRate = 1 } = req.body;
  const numPrice = Number(price) || 0;
  const rate = (Number(commissionRate) > 0 ? Number(commissionRate) : 1) / 100;
  const baseCommission = Math.round(numPrice * rate);
  const vatAmount = Math.round(baseCommission * (Number(vatRate) / 100));
  const totalAmount = baseCommission + vatAmount;

  const quoteId = `quote-${randomBytes(8).toString('hex')}`;
  const signature = signQuote(quoteId, dealType, totalAmount);
  const now = Date.now();

  await db.insert(paymentQuotes).values({
    quoteId,
    dealType,
    payload: { totalAmount, baseCommission, vatAmount },
    signature,
    consumed: false,
    createdAt: now,
    expiresAt: now + 30 * 60 * 1000,
  });

  return res.json({
    success: true,
    data: {
      quoteId,
      baseCommission,
      vatAmount,
      totalAmount,
    },
  });
});

router.post('/verify-payment', authenticateUser, requirePermission('finance'), async (req: AuthenticatedRequest, res: Response) => {
  const { quoteId, party = 'party1' } = req.body;
  if (!quoteId || typeof quoteId !== 'string') {
    return res.status(400).json({ success: false, error: 'شناسه استعلام (quoteId) نامعتبر است.' });
  }

  const rows = await db.select().from(paymentQuotes).where(eq(paymentQuotes.quoteId, quoteId));
  const quote = rows[0];
  if (!quote) {
    return res.status(404).json({ success: false, error: 'استعلام مالی یافت نشد یا منقضی شده است.' });
  }

  if (quote.consumed) {
    return res.status(409).json({
      success: false,
      code: 'QUOTE_ALREADY_CONSUMED',
      error: 'این استعلام مالی قبلاً مصرف شده است و قابل تکرار نیست.',
    });
  }

  if (Date.now() > Number(quote.expiresAt)) {
    return res.status(400).json({ success: false, error: 'مهلت اعتبار استعلام مالی به پایان رسیده است.' });
  }

  const expectedSig = signQuote(quote.quoteId, quote.dealType, Number((quote.payload as any)?.totalAmount || 0));
  if (expectedSig !== quote.signature) {
    return res.status(400).json({ success: false, error: 'امضای امنیتی استعلام مالی نامعتبر است.' });
  }

  await db.update(paymentQuotes).set({ consumed: true, consumedAt: Date.now() }).where(eq(paymentQuotes.id, quote.id));

  return res.json({
    success: true,
    data: {
      gatewayVerified: false,
      message: 'پرداخت تایید و استعلام قفل شد.',
      quoteId: quote.quoteId,
      party,
    },
  });
});

export default router;
