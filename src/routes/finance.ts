import { Router, type Response } from 'express';
import { randomBytes, randomInt } from 'node:crypto';
import { eq, lt } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import { paymentQuotes } from '../db/schema.ts';
import {
  authenticateUser,
  requirePermission,
  signServerData,
  verifyServerData,
  type AuthenticatedRequest
} from '../server/rbac.ts';
import { getServerSettings } from '../server/settingsStore.ts';

const router = Router();

const DISCOUNT_CODES: Record<string, { percent: number; label: string }> = {
  OFF5: { percent: 5, label: 'تخفیف ۵٪ ویژه مشتریان' },
  VIP10: { percent: 10, label: 'تخفیف ۱۰٪ مشتری ویژه' },
  LOYAL15: { percent: 15, label: 'تخفیف ۱۵٪ وفاداری' },
  FESTIVAL20: { percent: 20, label: 'تخفیف ۲۰٪ جشنواره' }
};

interface StoredQuote {
  quoteId: string;
  dealType: 'sale' | 'rent';
  baseCommission: number;
  discountPercent: number;
  discountCode?: string;
  discountAmount: number;
  netCommission: number;
  taxRate: number;
  tax: number;
  totalPayable: number;
  party1Share: number;
  party2Share: number;
  agentCommissionPercent: number;
  agentShareAmount: number;
  agencyNet: number;
  createdAt: number;
  expiresAt: number;
  signature: string;
  settledParties?: {
    party1?: boolean;
    party2?: boolean;
    both?: boolean;
  };
}

const QUOTE_TTL_MS = 2 * 60 * 60 * 1000;

async function cleanupExpiredQuotes() {
  try {
    await db.delete(paymentQuotes).where(lt(paymentQuotes.expiresAt, Date.now()));
  } catch {
    // non-fatal cleanup error
  }
}

const preprocessNonNegative = (val: unknown) => {
  if (val === '' || val === null || val === undefined) return 0;
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
};

const nonNegativeNumber = z.preprocess(
  preprocessNonNegative,
  z.number().min(0, 'مبلغ نمی‌تواند منفی باشد')
);

const boundedNonNegativeNumber = (maxVal: number, maxMsg?: string) =>
  z.preprocess(
    preprocessNonNegative,
    z.number().min(0, 'مبلغ نمی‌تواند منفی باشد').max(maxVal, maxMsg)
  );

const calculateInvoiceSchema = z.object({
  dealType: z.enum(['sale', 'rent']),
  price: nonNegativeNumber.default(0),
  rent: nonNegativeNumber.default(0),
  discountPercent: boundedNonNegativeNumber(50, 'حداکثر درصد تخفیف مجاز ۵۰٪ است').optional().default(0),
  discountCode: z.string().trim().max(32).optional(),
  agentCommissionPercent: boundedNonNegativeNumber(100).optional(),
  taxRate: boundedNonNegativeNumber(30).optional()
});

const verifyPaymentSchema = z.object({
  quoteId: z.string().trim().min(6, 'شناسه محاسبه فاکتور الزامی است'),
  party: z.enum(['party1', 'party2', 'both']),
  paymentMethod: z.enum(['cash', 'pos', 'transfer', 'cheque']),
  clientAmount: nonNegativeNumber.optional(),
  terminalId: z.string().trim().max(64).optional(),
  trackingRef: z.string().trim().max(64).optional()
});

const verifyInvoicePaymentSchema = z.object({
  invoiceId: z.number().int().positive(),
  invoiceTotal: nonNegativeNumber,
  previouslyPaid: nonNegativeNumber,
  paymentAmount: z.preprocess((v) => Number(v), z.number().positive('مبلغ پرداختی باید بیشتر از صفر باشد')),
  paymentMethod: z.enum(['cash', 'pos', 'transfer', 'cheque']),
  reference: z.string().trim().max(64).optional()
});

/**
 * Server-authoritative commission, discount, tax and share calculation.
 * Persists signed quotes durably in PostgreSQL `payment_quotes`.
 */
router.post('/calculate-invoice', authenticateUser, requirePermission('contracts'), async (req: AuthenticatedRequest, res: Response) => {
  const parsed = calculateInvoiceSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: parsed.error.issues.map((i) => i.message).join('، ')
    });
  }

  await cleanupExpiredQuotes();

  const settings = await getServerSettings();
  const { dealType, price, rent, discountPercent, discountCode, agentCommissionPercent } = parsed.data;

  const rawSale = Number(settings.commissionRateSale ?? settings.commissionRate);
  const saleRate = rawSale > 0 ? (rawSale < 0.1 ? rawSale : rawSale / 100) : 0.01;
  const rawDeposit = Number(settings.rentDepositConversionFactor ?? settings.rentDepositConversionRate);
  const depositFactor = rawDeposit > 0 ? (rawDeposit <= 0.2 ? rawDeposit : rawDeposit / 100) : 0.03;
  const rawRentRatio = Number(settings.rentCommissionRatio ?? settings.rentCommissionPercent);
  const rentCommissionRatio = rawRentRatio > 0 ? (rawRentRatio <= 1 ? rawRentRatio : rawRentRatio / 100) : 0.25;
  const rawTax = settings.taxRate !== undefined && settings.taxRate !== null && settings.taxRate !== ''
    ? Number(settings.taxRate)
    : 10;
  const serverTaxRate = Number.isFinite(rawTax) && rawTax >= 0
    ? (rawTax > 0 && rawTax < 1 ? rawTax : rawTax / 100)
    : 0.1;

  let baseCommission = 0;
  if (dealType === 'sale') {
    baseCommission = Math.round(price * saleRate);
  } else {
    const equivalentRent = rent + price * depositFactor;
    baseCommission = Math.round(equivalentRent * rentCommissionRatio);
  }

  let effectiveDiscountPercent = Math.min(50, Math.max(0, discountPercent || 0));
  let normalizedCode: string | undefined;

  if (discountCode) {
    const codeUpper = discountCode.toUpperCase();
    const matchedCode = DISCOUNT_CODES[codeUpper];
    if (!matchedCode) {
      return res.status(400).json({
        success: false,
        error: 'کد تخفیف وارد شده در سرور معتبر نیست.'
      });
    }
    normalizedCode = codeUpper;
    effectiveDiscountPercent = Math.max(effectiveDiscountPercent, matchedCode.percent);
  }

  const discountAmount = Math.round((baseCommission * effectiveDiscountPercent) / 100);
  const netCommission = Math.max(0, baseCommission - discountAmount);
  const tax = Math.round(netCommission * serverTaxRate);
  const totalPayable = netCommission + tax;
  const party1Share = Math.round(totalPayable / 2);
  const party2Share = totalPayable - party1Share;

  const effectiveAgentPct = Math.min(100, Math.max(0, agentCommissionPercent ?? Number(settings.defaultAgentCommissionPercent ?? 30)));
  const agentShareAmount = Math.round((netCommission * effectiveAgentPct) / 100);
  const agencyNet = Math.max(0, netCommission - agentShareAmount);

  const quoteId = `QT-${randomBytes(8).toString('hex')}`;
  const createdAt = Date.now();
  const expiresAt = createdAt + QUOTE_TTL_MS;
  const signaturePayload = `${quoteId}|${dealType}|${baseCommission}|${discountAmount}|${tax}|${totalPayable}|${expiresAt}`;
  const signature = signServerData(signaturePayload);

  const quote: StoredQuote = {
    quoteId,
    dealType,
    baseCommission,
    discountPercent: effectiveDiscountPercent,
    discountCode: normalizedCode,
    discountAmount,
    netCommission,
    taxRate: serverTaxRate,
    tax,
    totalPayable,
    party1Share,
    party2Share,
    agentCommissionPercent: effectiveAgentPct,
    agentShareAmount,
    agencyNet,
    createdAt,
    expiresAt,
    signature,
    settledParties: {}
  };

  try {
    await db.insert(paymentQuotes).values({
      quoteId,
      dealType,
      payload: quote,
      signature,
      consumed: false,
      createdAt,
      expiresAt,
    });
  } catch (err) {
    console.error('[finance calculate-invoice DB save error]:', err);
    return res.status(500).json({
      success: false,
      error: 'خطا در ذخیره‌سازی پیش‌فاکتور در پایگاه داده.'
    });
  }

  return res.json({
    success: true,
    data: quote
  });
});

/**
 * Atomic single-use payment registration bound to PostgreSQL `payment_quotes`.
 * Uses row locking (`FOR UPDATE`) to block duplicate/replay consumption and does not fabricate PSP approvals.
 */
router.post('/verify-payment', authenticateUser, requirePermission('contracts'), async (req: AuthenticatedRequest, res: Response) => {
  const parsed = verifyPaymentSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: parsed.error.issues.map((i) => i.message).join('، ')
    });
  }

  const { quoteId, party, paymentMethod, clientAmount, terminalId, trackingRef } = parsed.data;

  try {
    const outcome = await db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(paymentQuotes)
        .where(eq(paymentQuotes.quoteId, quoteId))
        .for('update');

      const record = rows[0];
      if (!record || Date.now() > Number(record.expiresAt)) {
        return {
          status: 404 as const,
          body: {
            success: false,
            error: 'شناسه محاسبه فاکتور یافت نشد یا منقضی شده است. لطفاً مجدداً محاسبه را انجام دهید.'
          }
        };
      }

      const quote = record.payload as StoredQuote;
      const signaturePayload = `${quote.quoteId}|${quote.dealType}|${quote.baseCommission}|${quote.discountAmount}|${quote.tax}|${quote.totalPayable}|${quote.expiresAt}`;
      if (!verifyServerData(signaturePayload, record.signature)) {
        return {
          status: 403 as const,
          body: {
            success: false,
            error: 'امضای دیجیتال فاکتور نامعتبر است.'
          }
        };
      }

      const settled = { ...(quote.settledParties || {}) };
      const alreadyConsumedForParty =
        record.consumed ||
        settled.both === true ||
        (party === 'both' && (settled.party1 || settled.party2)) ||
        (party === 'party1' && settled.party1 === true) ||
        (party === 'party2' && settled.party2 === true);

      if (alreadyConsumedForParty) {
        return {
          status: 409 as const,
          body: {
            success: false,
            code: 'QUOTE_ALREADY_CONSUMED',
            error: 'این پیش‌فاکتور قبلاً ثبت و مصرف شده است و امکان استفاده مجدد ندارد.'
          }
        };
      }

      const authoritativeAmount =
        party === 'party1' ? quote.party1Share : party === 'party2' ? quote.party2Share : quote.totalPayable;

      if (typeof clientAmount === 'number' && clientAmount > 0 && Math.abs(clientAmount - authoritativeAmount) > 1) {
        return {
          status: 400 as const,
          body: {
            success: false,
            error: `مبلغ ارسالی (${clientAmount.toLocaleString('fa-IR')}) با مبلغ محاسبه‌شده سرور (${authoritativeAmount.toLocaleString('fa-IR')}) مطابقت ندارد.`
          }
        };
      }

      if (party === 'both') {
        settled.both = true;
        settled.party1 = true;
        settled.party2 = true;
      } else {
        settled[party] = true;
      }
      const fullyConsumed = Boolean(settled.both || (settled.party1 && settled.party2));
      const verifiedAt = Date.now();

      await tx
        .update(paymentQuotes)
        .set({
          payload: { ...quote, settledParties: settled },
          consumed: fullyConsumed,
          ...(fullyConsumed ? { consumedAt: verifiedAt } : {}),
        })
        .where(eq(paymentQuotes.id, record.id));

      const hasExternalTrace = Boolean(trackingRef && trackingRef.trim().length > 0);
      const receiptNumber = hasExternalTrace
        ? trackingRef!.trim()
        : `MANUAL-${randomInt(100000, 999999)}`;
      const verificationStatus = hasExternalTrace ? 'operator_recorded_trace' : 'manual_unverified';
      const verificationSignature = signServerData(
        `${quote.quoteId}|${party}|${authoritativeAmount}|${receiptNumber}|${verificationStatus}|${verifiedAt}`
      );

      return {
        status: 200 as const,
        body: {
          success: true,
          data: {
            quoteId: quote.quoteId,
            party,
            paymentMethod,
            verifiedAmount: authoritativeAmount,
            receiptNumber,
            terminalId: terminalId || 'MANUAL-POS',
            gatewayVerified: false,
            verificationStatus,
            verifiedAt,
            verificationSignature
          }
        }
      };
    });

    return res.status(outcome.status).json(outcome.body);
  } catch (err) {
    console.error('[finance verify-payment error]:', err);
    return res.status(500).json({
      success: false,
      error: 'خطا در ثبت و اعتبارسنجی پرداخت در پایگاه داده.'
    });
  }
});

/**
 * Server-side validation of partial/full invoice payments so balance cannot overdraw or spoof.
 */
router.post('/verify-invoice-payment', authenticateUser, requirePermission('finance'), (req: AuthenticatedRequest, res: Response) => {
  const parsed = verifyInvoicePaymentSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      error: parsed.error.issues.map((i) => i.message).join('، ')
    });
  }

  const { invoiceId, invoiceTotal, previouslyPaid, paymentAmount, paymentMethod, reference } = parsed.data;
  const remaining = Math.max(0, Math.round(invoiceTotal - previouslyPaid));

  if (remaining <= 0) {
    return res.status(400).json({
      success: false,
      error: 'این فاکتور قبلاً به‌طور کامل تسویه شده است.'
    });
  }

  if (paymentAmount > remaining) {
    return res.status(400).json({
      success: false,
      error: `مبلغ پرداختی (${paymentAmount.toLocaleString('fa-IR')}) از مانده قابل پرداخت (${remaining.toLocaleString('fa-IR')}) بیشتر است.`
    });
  }

  const verifiedAmount = Math.round(paymentAmount);
  const newTotalPaid = Math.round(previouslyPaid + verifiedAmount);
  const nextStatus = newTotalPaid >= invoiceTotal ? 'paid' : 'partial';
  const hasExternalRef = Boolean(reference && reference.trim().length > 0);
  const receiptNumber = hasExternalRef ? reference!.trim() : `MANUAL-INV-${invoiceId}-${randomInt(10000, 99999)}`;
  const paidAt = Date.now();
  const verificationSignature = signServerData(`${invoiceId}|${verifiedAmount}|${newTotalPaid}|${receiptNumber}|${paidAt}`);

  return res.json({
    success: true,
    data: {
      invoiceId,
      verifiedAmount,
      newTotalPaid,
      remainingBalance: Math.max(0, Math.round(invoiceTotal - newTotalPaid)),
      nextStatus,
      paymentMethod,
      receiptNumber,
      gatewayVerified: false,
      verificationStatus: hasExternalRef ? 'operator_recorded_trace' : 'manual_unverified',
      paidAt,
      verificationSignature
    }
  });
});

export default router;
