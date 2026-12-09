import { Router, type Response } from 'express';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import mediaRouter from './media.ts';
import matchingRouter from './matching.ts';
import { db } from '../db/index.ts';
import {
  users,
  customers,
  contracts,
  invoices,
  payments,
  messageLogs,
  auditLogs,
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
import {
  authenticateUser,
  requireRole,
  requirePermission,
  getAllUsersSafe,
  findUserById,
  ROLE_LABELS_FA,
  type PermissionKey,
  type UserRole,
  type AuthenticatedRequest,
} from '../server/rbac.ts';
import { encryptSensitive, decryptSensitive, createBlindIndex } from '../server/crypto.ts';
import { addServerAuditLog } from '../server/audit.ts';
import {
  getServerSettings,
  saveServerSettings,
  sanitizeSettingsForClient,
} from '../server/settingsStore.ts';
import {
  tryParseToPostgresDate,
  formatPostgresDateToJalali,
  todayPostgresDate,
} from '../utils/dateValidation.ts';

const router = Router();

const positiveIntParam = z.coerce.number().int().positive();

function serverErrorResponse(res: Response, logContext: string, error: unknown, status = 500) {
  console.error(`[API Error - ${logContext}]:`, error);
  return res.status(status).json({ error: 'خطای داخلی سرور رخ داد.' });
}

class BulkValidationError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

// Common helpers for date normalization & serialization
const optDateField = z.union([z.string(), z.date(), z.null()]).optional();
const optStr = z.string().max(10000).nullable().optional();
const optLongStr = z.string().max(200000).nullable().optional();
const optNum = z.coerce.number().finite().nullable().optional();
const optInt = z.coerce.number().int().nullable().optional();
const optBool = z.boolean().nullable().optional();
const strArray = z.array(z.string()).nullable().optional();
const anyArray = z.array(z.any()).nullable().optional();

interface TableConfig {
  schema: any;
  middlewares: any[];
  createSchema: z.ZodObject<any>;
  updateSchema: z.ZodObject<any>;
  dateFields: string[];
  requiredDateFields?: string[];
  stripIdOnCreate?: boolean;
}

const customerSchema = z.object({
  id: optInt,
  agencyId: z.string().max(120).optional(),
  fullName: z.string().trim().min(1, 'نام کامل مشتری الزامی است').max(200),
  nationalId: optStr,
  phone: z.string().trim().min(1, 'شماره تماس مشتری الزامی است').max(40),
  phone2: optStr,
  birthDate: optDateField,
  contractEndDate: optDateField,
  contractStartDate: optDateField,
  rentPaymentDate: optDateField,
  rentDueDay: optInt,
  autoSendMessages: optBool,
  description: optStr,
  roles: strArray,
  customerType: optStr,
  hasUncollectedCheque: optBool,
  hasDebt: optBool,
  debtAmount: optNum,
  messengerId: optStr,
  telegramId: optStr,
  rubikaId: optStr,
  baleId: optStr,
  isStarred: optBool,
  tags: strArray,
  notes: anyArray,
  updatedAt: optNum,
  syncStatus: optStr,
  createdAt: optNum,
}).strip();

const contractSchema = z.object({
  id: optInt,
  agencyId: z.string().max(120).optional(),
  contractNumber: z.string().trim().min(1).max(120),
  date: optDateField,
  endDate: optDateField,
  party1Role: optStr,
  party2Role: optStr,
  party1: z.any().nullable().optional(),
  party2: z.any().nullable().optional(),
  type: z.string().trim().min(1).max(60),
  price: z.coerce.number().min(0).default(0),
  rent: z.coerce.number().min(0).default(0),
  commission: z.coerce.number().min(0).default(0),
  tax: z.coerce.number().min(0).default(0),
  totalPayable: z.coerce.number().min(0).default(0),
  party1PaymentMethod: optStr,
  party2PaymentMethod: optStr,
  party1PosStatus: optStr,
  party2PosStatus: optStr,
  party1PosReceipt: optStr,
  party2PosReceipt: optStr,
  party1ChequeDate: optDateField,
  party2ChequeDate: optDateField,
  party1SharePercent: optInt,
  rentDueDay: optInt,
  renewalDate: optDateField,
  renewedCount: optInt,
  discountPercent: optNum,
  discountCode: optStr,
  discountAmount: optNum,
  quoteId: optStr,
  calculationSignature: optStr,
  party1PosVerificationSignature: optStr,
  party2PosVerificationSignature: optStr,
  agentName: optStr,
  agentPhone: optStr,
  agentLicenseCode: optStr,
  agentCommissionPercent: optNum,
  agentShareAmount: optNum,
  showAgentOnInvoice: optBool,
  propertyAddress: optStr,
  propertyType: optStr,
  propertyArea: optNum,
  propertyRooms: optInt,
  propertyCode: optStr,
  description: optStr,
  scannedDocuments: anyArray,
  status: z.string().trim().min(1).max(60).default('completed'),
  updatedAt: optNum,
  syncStatus: optStr,
  createdAt: optNum,
}).strip();

const invoiceSchema = z.object({
  id: optInt,
  agencyId: z.string().max(120).optional(),
  invoiceNumber: z.string().trim().min(1).max(120),
  contractId: optInt,
  contractNumber: z.string().trim().min(1).max(120),
  customerId: optInt,
  customerName: z.string().trim().min(1).max(200),
  customerPhone: optStr,
  partyRole: optStr,
  subtotal: z.coerce.number().min(0).default(0),
  tax: z.coerce.number().min(0).default(0),
  total: z.coerce.number().min(0),
  paidAmount: z.coerce.number().min(0).default(0),
  status: z.string().trim().min(1).max(40).default('unpaid'),
  issuedAt: optNum,
  dueDate: optDateField,
}).strip();

const paymentSchema = z.object({
  id: optInt,
  agencyId: z.string().max(120).optional(),
  invoiceId: z.coerce.number().int().positive(),
  contractId: optInt,
  amount: z.coerce.number().min(0),
  paymentMethod: z.string().trim().min(1).max(60),
  status: z.string().trim().min(1).max(40).default('paid'),
  reference: optStr,
  receiptNumber: optStr,
  verificationSignature: optStr,
  chequeDate: optDateField,
  note: optStr,
  notes: optStr,
  paidAt: optNum,
  createdAt: optNum,
}).strip();

const messageLogSchema = z.object({
  id: optInt,
  agencyId: z.string().max(120).optional(),
  date: optNum,
  customerName: z.string().trim().min(1).max(200),
  phone: z.string().trim().min(1).max(60),
  messenger: z.string().max(40).default('telegram'),
  platform: optStr,
  message: z.string().trim().min(1).max(10000),
  status: z.string().trim().min(1).max(40).default('sent'),
  chatId: optStr,
  updatedAt: optNum,
  syncStatus: optStr,
  createdAt: optNum,
}).strip();

const auditLogSchema = z.object({
  id: optInt,
  agencyId: z.string().max(120).optional(),
  action: z.string().trim().min(1).max(80),
  entity: z.string().trim().min(1).max(80),
  entityId: optStr,
  description: z.string().trim().min(1).max(4000),
  before: z.any().nullable().optional(),
  after: z.any().nullable().optional(),
  createdAt: optNum,
}).strip();

const areaSchema = z.object({
  id: optInt,
  name: z.string().trim().min(1).max(200),
  city: optStr,
  parentId: optInt,
  sortOrder: optInt,
  createdAt: optNum,
}).strip();

const propertySchema = z.object({
  id: optInt,
  agencyId: z.string().max(120).optional(),
  code: optStr,
  title: optStr,
  dealType: optStr,
  propertyType: z.string().trim().min(1).max(80),
  transactionType: z.string().trim().min(1).max(80).default('sale'),
  status: z.string().trim().min(1).max(60).default('available'),
  price: optNum,
  deposit: optNum,
  rent: optNum,
  monthlyRent: optNum,
  area: optNum,
  rooms: optInt,
  bedrooms: optInt,
  bathrooms: optInt,
  floor: optInt,
  totalFloors: optInt,
  yearBuilt: optInt,
  parkingSpaces: optInt,
  documentType: optStr,
  neighborhood: optStr,
  address: optStr,
  areaId: optStr,
  latitude: optNum,
  longitude: optNum,
  postalCode: optStr,
  locationArea: optStr,
  registeredByAgentId: optStr,
  registeredByAgentName: optStr,
  registeredByAgentPhone: optStr,
  isSharedOnBoard: optBool,
  boardSharedAt: optNum,
  publicVisibilitySettings: z.any().nullable().optional(),
  features: strArray,
  description: optStr,
  notes: optStr,
  ownerId: optInt,
  ownerName: optStr,
  ownerPhone: optStr,
  residentName: optStr,
  residentPhone: optStr,
  generatedDescription: optStr,
  assignedAgentId: optInt,
  source: z.string().max(40).default('agency'),
  createdByUserId: optInt,
  listedAt: optNum,
  createdAt: optNum,
  updatedAt: optNum,
}).strip();

const propertyImageSchema = z.object({
  id: optInt,
  propertyId: z.coerce.number().int().positive(),
  url: z.string().trim().min(1).max(2000),
  caption: optStr,
  isPrimary: optBool,
  sortOrder: optInt,
  createdAt: optNum,
}).strip();

const propertyMediaSchema = z.object({
  id: optInt,
  propertyId: z.coerce.number().int().positive(),
  type: z.string().trim().min(1).max(40),
  url: z.string().trim().min(1).max(2000),
  thumbnailUrl: optStr,
  mimeType: optStr,
  sizeBytes: optInt,
  originalName: optStr,
  width: optInt,
  height: optInt,
  duration: optInt,
  caption: optStr,
  isPrimary: optBool,
  sortOrder: optInt,
  createdAt: optNum,
}).strip();

const propertyRequestSchema = z.object({
  id: optInt,
  agencyId: z.string().max(120).optional(),
  customerId: optInt,
  customerName: optStr,
  customerPhone: optStr,
  title: optStr,
  dealType: optStr,
  transactionType: z.string().trim().min(1).max(80).default('sale'),
  propertyType: optStr,
  status: z.string().trim().min(1).max(60).default('open'),
  minPrice: optNum,
  maxPrice: optNum,
  minDeposit: optNum,
  maxDeposit: optNum,
  minRent: optNum,
  maxRent: optNum,
  minMonthlyRent: optNum,
  maxMonthlyRent: optNum,
  minArea: optNum,
  maxArea: optNum,
  minBedrooms: optInt,
  maxBedrooms: optInt,
  minRooms: optInt,
  areaId: optStr,
  preferredAreas: strArray,
  preferredNeighborhoods: strArray,
  features: strArray,
  description: optStr,
  notes: optStr,
  assignedAgentId: optStr,
  source: z.string().max(40).default('agency'),
  createdByUserId: optInt,
  createdAt: optNum,
  updatedAt: optNum,
  expiresAt: optNum,
}).strip();

const propertyShareSchema = z.object({
  id: optInt,
  agencyId: z.string().max(120).optional(),
  propertyId: z.coerce.number().int().positive(),
  customerId: z.coerce.number().int().positive(),
  requestId: optInt,
  channel: z.string().trim().min(1).max(40),
  message: z.string().trim().min(1).max(10000),
  status: z.string().trim().min(1).max(40).default('pending'),
  matchScore: optInt,
  createdAt: optNum,
}).strip();

const accountSchema = z.object({
  id: optInt,
  agencyId: z.string().max(120).optional(),
  code: z.string().trim().min(1).max(80),
  title: z.string().trim().min(1).max(200),
  nature: z.string().trim().min(1).max(60),
  level: z.string().trim().min(1).max(60),
  parentId: optInt,
  isSystem: optBool,
  isTrustAccount: optBool,
  balance: optNum,
  createdAt: optNum,
}).strip();

const journalEntrySchema = z.object({
  id: optInt,
  agencyId: z.string().max(120).optional(),
  voucherNumber: z.coerce.number().int(),
  date: optDateField,
  description: z.string().trim().min(1).max(4000),
  status: z.string().trim().min(1).max(40).default('approved'),
  referenceType: optStr,
  referenceId: optStr,
  items: z.array(z.any()),
  totalDebit: z.coerce.number().min(0),
  totalCredit: z.coerce.number().min(0),
  createdAt: optNum,
}).strip();

const chequeSchema = z.object({
  id: optInt,
  agencyId: z.string().max(120).optional(),
  chequeNumber: z.string().trim().min(1).max(80),
  sayadNumber: z.string().trim().min(1).max(80),
  type: z.string().trim().min(1).max(40),
  bankName: z.string().trim().min(1).max(120),
  bankBranch: optStr,
  amount: z.coerce.number().min(0),
  dueDate: optDateField,
  issuerName: z.string().trim().min(1).max(200),
  issuerNationalCode: optStr,
  recipientName: z.string().trim().min(1).max(200),
  status: z.string().trim().min(1).max(40),
  contractId: optInt,
  customerId: optInt,
  description: optStr,
  createdAt: optNum,
  updatedAt: optNum,
}).strip();

const guaranteeSchema = z.object({
  id: optInt,
  agencyId: z.string().max(120).optional(),
  contractId: optInt,
  contractNumber: optStr,
  documentType: z.string().trim().min(1).max(60),
  purpose: z.string().trim().min(1).max(200),
  serialNumber: z.string().trim().min(1).max(120),
  amount: z.coerce.number().min(0),
  dueDate: optDateField,
  delivererName: z.string().trim().min(1).max(200),
  delivererPhone: optStr,
  receiverName: z.string().trim().min(1).max(200),
  receiverPhone: optStr,
  signers: z.string().trim().min(1).max(500),
  status: z.string().trim().min(1).max(40),
  bankName: optStr,
  description: optStr,
  receiptDate: optDateField,
  createdAt: optNum,
  updatedAt: optNum,
}).strip();

const expenseSchema = z.object({
  id: optInt,
  agencyId: z.string().max(120).optional(),
  title: z.string().trim().min(1).max(200),
  category: z.string().trim().min(1).max(120),
  amount: z.coerce.number().min(0),
  date: optDateField,
  paidFromAccountId: z.coerce.number().int(),
  paidTo: optStr,
  receiptNumber: optStr,
  description: optStr,
  createdAt: optNum,
}).strip();

const deletedItemSchema = z.object({
  id: optInt,
  agencyId: z.string().max(120).optional(),
  itemType: z.string().trim().min(1).max(80),
  itemTitle: z.string().trim().min(1).max(500),
  itemId: optStr,
  deletedAt: z.coerce.number().int(),
  data: z.any(),
}).strip();

const correspondenceSchema = z.object({
  id: optInt,
  agencyId: z.string().max(120).optional(),
  letterNumber: z.string().trim().min(1).max(120),
  letterDate: optDateField,
  subject: z.string().trim().min(1).max(400),
  category: z.string().trim().min(1).max(80),
  letterType: z.string().trim().min(1).max(60),
  sender: z.string().trim().min(1).max(200),
  senderPhone: optStr,
  recipient: z.string().trim().min(1).max(200),
  recipientPhone: optStr,
  recipientEmail: optStr,
  content: optLongStr.default(''),
  paperSize: z.string().trim().min(1).max(40).default('a4'),
  hasLetterhead: optBool,
  hasStamp: optBool,
  hasSignature: optBool,
  signatureName: optStr,
  copyTo: optStr,
  attachmentsSummary: optStr,
  scannedImageBase64: optLongStr,
  tags: strArray,
  aiExtractedText: optLongStr,
  aiSuggestedReply: optLongStr,
  aiDraftReplies: z.any().nullable().optional(),
  status: z.string().trim().min(1).max(40).default('draft'),
  sentVia: strArray,
  createdAt: optNum,
  updatedAt: optNum,
}).strip();

const ticketSchema = z.object({
  id: optInt,
  agencyId: z.string().max(120).optional(),
  ticketNumber: z.string().trim().min(1).max(120),
  senderName: z.string().trim().min(1).max(200),
  senderPhone: optStr,
  senderPlatform: z.string().trim().min(1).max(40),
  senderChatId: optStr,
  subject: optStr,
  message: z.string().trim().min(1).max(20000),
  category: optStr,
  aiAnalysis: optLongStr,
  aiSuggestedReply: optLongStr,
  aiDraftOptions: z.any().nullable().optional(),
  aiModelUsed: optStr,
  managerApprovedReply: optLongStr,
  status: z.string().trim().min(1).max(40).default('pending_ai'),
  sentVia: optStr,
  createdAt: optNum,
  resolvedAt: optNum,
}).strip();

function perm(permission: PermissionKey) {
  return [authenticateUser, requirePermission(permission)];
}

const TABLE_REGISTRY: Record<string, TableConfig> = {
  customers: {
    schema: customers,
    middlewares: perm('customers'),
    createSchema: customerSchema,
    updateSchema: customerSchema.partial(),
    dateFields: ['birthDate', 'contractEndDate', 'contractStartDate', 'rentPaymentDate'],
  },
  contracts: {
    schema: contracts,
    middlewares: perm('contracts'),
    createSchema: contractSchema,
    updateSchema: contractSchema.partial(),
    dateFields: ['date', 'endDate', 'party1ChequeDate', 'party2ChequeDate', 'renewalDate'],
    requiredDateFields: ['date'],
  },
  invoices: {
    schema: invoices,
    middlewares: perm('finance'),
    createSchema: invoiceSchema,
    updateSchema: invoiceSchema.partial(),
    dateFields: ['dueDate'],
  },
  payments: {
    schema: payments,
    middlewares: perm('finance'),
    createSchema: paymentSchema,
    updateSchema: paymentSchema.partial(),
    dateFields: ['chequeDate'],
  },
  messageLogs: {
    schema: messageLogs,
    middlewares: perm('correspondence'),
    createSchema: messageLogSchema,
    updateSchema: messageLogSchema.partial(),
    dateFields: [],
  },
  auditLogs: {
    schema: auditLogs,
    middlewares: [authenticateUser, requireRole('admin')],
    createSchema: auditLogSchema,
    updateSchema: auditLogSchema.partial(),
    dateFields: [],
  },
  properties: {
    schema: properties,
    middlewares: perm('properties'),
    createSchema: propertySchema,
    updateSchema: propertySchema.partial(),
    dateFields: [],
  },
  areas: {
    schema: areas,
    middlewares: perm('properties'),
    createSchema: areaSchema,
    updateSchema: areaSchema.partial(),
    dateFields: [],
  },
  propertyImages: {
    schema: propertyImages,
    middlewares: perm('properties'),
    createSchema: propertyImageSchema,
    updateSchema: propertyImageSchema.partial(),
    dateFields: [],
  },
  propertyMedia: {
    schema: propertyMedia,
    middlewares: perm('properties'),
    createSchema: propertyMediaSchema,
    updateSchema: propertyMediaSchema.partial(),
    dateFields: [],
  },
  propertyRequests: {
    schema: propertyRequests,
    middlewares: perm('properties'),
    createSchema: propertyRequestSchema,
    updateSchema: propertyRequestSchema.partial(),
    dateFields: [],
  },
  propertyShares: {
    schema: propertyShares,
    middlewares: perm('properties'),
    createSchema: propertyShareSchema,
    updateSchema: propertyShareSchema.partial(),
    dateFields: [],
  },
  accounts: {
    schema: accounts,
    middlewares: perm('finance'),
    createSchema: accountSchema,
    updateSchema: accountSchema.partial(),
    dateFields: [],
  },
  journalEntries: {
    schema: journalEntries,
    middlewares: perm('finance'),
    createSchema: journalEntrySchema,
    updateSchema: journalEntrySchema.partial(),
    dateFields: ['date'],
    requiredDateFields: ['date'],
  },
  cheques: {
    schema: cheques,
    middlewares: perm('finance'),
    createSchema: chequeSchema,
    updateSchema: chequeSchema.partial(),
    dateFields: ['dueDate'],
    requiredDateFields: ['dueDate'],
  },
  guarantees: {
    schema: guarantees,
    middlewares: perm('finance'),
    createSchema: guaranteeSchema,
    updateSchema: guaranteeSchema.partial(),
    dateFields: ['dueDate', 'receiptDate'],
  },
  expenses: {
    schema: expenses,
    middlewares: perm('finance'),
    createSchema: expenseSchema,
    updateSchema: expenseSchema.partial(),
    dateFields: ['date'],
    requiredDateFields: ['date'],
  },
  deletedItems: {
    schema: deletedItems,
    middlewares: [authenticateUser, requireRole('admin')],
    createSchema: deletedItemSchema,
    updateSchema: deletedItemSchema.partial(),
    dateFields: [],
  },
  correspondences: {
    schema: correspondences,
    middlewares: perm('correspondence'),
    createSchema: correspondenceSchema,
    updateSchema: correspondenceSchema.partial(),
    dateFields: ['letterDate'],
    requiredDateFields: ['letterDate'],
  },
  tickets: {
    schema: tickets,
    middlewares: perm('correspondence'),
    createSchema: ticketSchema,
    updateSchema: ticketSchema.partial(),
    dateFields: [],
  },
};

function normalizeRecordDatesForWrite(
  data: Record<string, any>,
  dateFields: string[],
  requiredDateFields: string[] = [],
  isCreate = false
): { ok: true; data: Record<string, any> } | { ok: false; error: string } {
  const out = { ...data };
  for (const field of dateFields) {
    const present = Object.prototype.hasOwnProperty.call(out, field);
    if (!present) {
      if (isCreate && requiredDateFields.includes(field)) {
        out[field] = todayPostgresDate();
      }
      continue;
    }

    const raw = out[field];
    if (raw === null || raw === undefined || raw === '') {
      if (requiredDateFields.includes(field)) {
        if (isCreate) {
          out[field] = todayPostgresDate();
        } else {
          return { ok: false, error: `فیلد تاریخ «${field}» الزامی است.` };
        }
      } else {
        out[field] = null;
      }
      continue;
    }

    const parsed = tryParseToPostgresDate(raw);
    if (!parsed.ok) {
      return { ok: false, error: (parsed as { ok: false; error: string }).error };
    }
    out[field] = parsed.value;
  }
  return { ok: true, data: out };
}

function serializeRowDatesForRead(row: Record<string, any>, dateFields: string[]): Record<string, any> {
  if (!row || dateFields.length === 0) return row;
  const out = { ...row };
  for (const field of dateFields) {
    if (out[field] !== null && out[field] !== undefined && out[field] !== '') {
      out[field] = formatPostgresDateToJalali(out[field]);
    }
  }
  return out;
}

function registerCrudRoutes(tableName: string, cfg: TableConfig) {
  const { schema: tableSchema, middlewares, createSchema, updateSchema, dateFields, requiredDateFields } = cfg;

  // Read all rows
  router.get(`/${tableName}`, ...middlewares, async (_req: AuthenticatedRequest, res: Response) => {
    try {
      const rows = await db.select().from(tableSchema);
      res.json(rows.map((r: any) => serializeRowDatesForRead(r, dateFields)));
    } catch (e) {
      serverErrorResponse(res, `GET /${tableName}`, e);
    }
  });

  // Only admin may read auditLogs directly
  if (tableName === 'auditLogs') {
    // Allow authenticated writeAuditLog internally while restricting full listing to admin/manager
  }

  // Read single row by ID
  router.get(`/${tableName}/:id`, ...middlewares, async (req: AuthenticatedRequest, res: Response) => {
    const idParsed = positiveIntParam.safeParse(req.params.id);
    if (!idParsed.success) {
      return res.status(400).json({ error: 'شناسه رکورد نامعتبر است.' });
    }
    try {
      const rows = await db.select().from(tableSchema).where(eq(tableSchema.id, idParsed.data));
      if (!rows[0]) return res.status(404).json({ error: 'رکورد یافت نشد.' });
      res.json(serializeRowDatesForRead(rows[0] as any, dateFields));
    } catch (e) {
      serverErrorResponse(res, `GET /${tableName}/:id`, e);
    }
  });

  // Create row
  router.post(`/${tableName}`, ...middlewares, async (req: AuthenticatedRequest, res: Response) => {
    if (tableName === 'auditLogs') {
      return res.status(403).json({ error: 'ثبت مستقیم گزارش‌های امنیتی توسط کلاینت مجاز نیست.' });
    }

    const parsed = createSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'اطلاعات ارسالی نامعتبر است.',
        details: parsed.error.issues.map((i) => i.message).slice(0, 3),
      });
    }

    const payload: Record<string, any> = { ...parsed.data };
    delete payload.id;
    const normalized = normalizeRecordDatesForWrite(payload, dateFields, requiredDateFields, true);
    if (!normalized.ok) {
      return res.status(400).json({ error: (normalized as { ok: false; error: string }).error });
    }

    try {
      const result = await db.insert(tableSchema).values(normalized.data).returning();
      const inserted = result[0] as any;
      const actor = req.user?.username || 'System';
      await addServerAuditLog('create', tableName, `Created record ID: ${inserted?.id}`, actor);
      res.json(inserted?.id);
    } catch (e) {
      serverErrorResponse(res, `POST /${tableName}`, e);
    }
  });

  // Bulk create/upsert rows (Atomic Transaction)
  router.post(`/${tableName}/bulk`, ...middlewares, async (req: AuthenticatedRequest, res: Response) => {
    if (tableName === 'auditLogs') {
      return res.status(403).json({ error: 'درج گروهی گزارش‌های امنیتی توسط کلاینت مجاز نیست.' });
    }

    const itemsRaw = Array.isArray(req.body?.items) ? req.body.items : Array.isArray(req.body) ? req.body : null;
    if (!itemsRaw) {
      return res.status(400).json({ error: 'آرایه آیتم‌ها برای ثبت گروهی الزامی است.' });
    }
    const mode = req.body?.mode === 'put' ? 'put' : 'add';

    try {
      const prepared: Array<{ explicitId?: number; data: Record<string, any> }> = [];
      for (const item of itemsRaw) {
        const parsed = createSchema.safeParse(item);
        if (!parsed.success) {
          throw new BulkValidationError('یکی از رکوردهای ارسالی نامعتبر است.', 400);
        }
        const rawData: Record<string, any> = { ...parsed.data };
        const explicitId = typeof rawData.id === 'number' && rawData.id > 0 ? rawData.id : undefined;
        if (mode === 'add') delete rawData.id;

        const normalized = normalizeRecordDatesForWrite(rawData, dateFields, requiredDateFields, true);
        if (!normalized.ok) {
          throw new BulkValidationError((normalized as { ok: false; error: string }).error, 400);
        }
        prepared.push({ explicitId, data: normalized.data });
      }

      const insertedIds = await db.transaction(async (tx) => {
        const ids: number[] = [];
        for (const entry of prepared) {
          if (mode === 'put' && entry.explicitId) {
            const updatePatch = { ...entry.data };
            delete updatePatch.id;
            const updated = await tx
              .update(tableSchema)
              .set(updatePatch)
              .where(eq(tableSchema.id, entry.explicitId))
              .returning();
            if (updated[0]) {
              ids.push((updated[0] as any).id);
              continue;
            }
            delete entry.data.id;
          }

          const inserted = await tx.insert(tableSchema).values(entry.data).returning();
          if (inserted[0]) ids.push((inserted[0] as any).id);
        }
        return ids;
      });

      await addServerAuditLog('bulk', tableName, `Bulk ${mode} (${insertedIds.length} rows)`, req.user?.username || 'System');
      res.json({ success: true, ids: insertedIds });
    } catch (e: any) {
      if (e instanceof BulkValidationError) {
        return res.status(e.status).json({ error: e.message });
      }
      serverErrorResponse(res, `POST /${tableName}/bulk`, e);
    }
  });

  // Update row
  router.put(`/${tableName}/:id`, ...middlewares, async (req: AuthenticatedRequest, res: Response) => {
    if (tableName === 'auditLogs') {
      return res.status(403).json({ error: 'گزارش‌های امنیتی قابل ویرایش نیستند (Append-Only).' });
    }

    const idParsed = positiveIntParam.safeParse(req.params.id);
    if (!idParsed.success) {
      return res.status(400).json({ error: 'شناسه رکورد نامعتبر است.' });
    }

    const parsed = updateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'اطلاعات ارسالی نامعتبر است.',
        details: parsed.error.issues.map((i) => i.message).slice(0, 3),
      });
    }

    const patch: Record<string, any> = { ...parsed.data };
    delete patch.id;
    const normalized = normalizeRecordDatesForWrite(patch, dateFields, requiredDateFields, false);
    if (!normalized.ok) {
      return res.status(400).json({ error: (normalized as { ok: false; error: string }).error });
    }

    try {
      await db.update(tableSchema).set(normalized.data).where(eq(tableSchema.id, idParsed.data));
      await addServerAuditLog('update', tableName, `Updated record ID: ${idParsed.data}`, req.user?.username || 'System');
      res.json({ success: true });
    } catch (e) {
      serverErrorResponse(res, `PUT /${tableName}/:id`, e);
    }
  });

  // Delete single row
  router.delete(`/${tableName}/:id`, ...middlewares, async (req: AuthenticatedRequest, res: Response) => {
    if (tableName === 'auditLogs') {
      return res.status(403).json({ error: 'حذف تکی گزارش‌های امنیتی مجاز نیست.' });
    }

    const idParsed = positiveIntParam.safeParse(req.params.id);
    if (!idParsed.success) {
      return res.status(400).json({ error: 'شناسه رکورد نامعتبر است.' });
    }
    try {
      await db.delete(tableSchema).where(eq(tableSchema.id, idParsed.data));
      await addServerAuditLog('delete', tableName, `Deleted record ID: ${idParsed.data}`, req.user?.username || 'System');
      res.json({ success: true });
    } catch (e) {
      serverErrorResponse(res, `DELETE /${tableName}/:id`, e);
    }
  });

  // Clear entire table (Admin only; auditLogs developer only)
  router.delete(
    `/${tableName}`,
    authenticateUser,
    requireRole(tableName === 'auditLogs' ? 'developer' : 'admin'),
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        await db.delete(tableSchema);
        if (tableName !== 'auditLogs') {
          await addServerAuditLog('clear', tableName, `Cleared table ${tableName}`, req.user?.username || 'System');
        } else {
          await addServerAuditLog('clear', 'auditLogs', 'Cleared auditLogs by developer', req.user?.username || 'developer');
        }
        res.json({ success: true });
      } catch (e) {
        serverErrorResponse(res, `DELETE /${tableName}`, e);
      }
    }
  );
}

for (const [tableName, cfg] of Object.entries(TABLE_REGISTRY)) {
  registerCrudRoutes(tableName, cfg);
}

// Strict safe projection & RBAC for /users (NEVER returns passwordHash, salt, or answer hashes)
const safeUserUpdateSchema = z
  .object({
    displayName: z.string().trim().min(1).max(120).optional(),
    description: z.string().trim().max(500).optional(),
    role: z.enum(['developer', 'admin', 'user', 'manager', 'agent', 'accountant', 'read_only', 'pending']).optional(),
    phone: z.string().trim().max(40).nullable().optional(),
    email: z.string().trim().email().max(120).nullable().optional().or(z.literal('')),
  })
  .strip();

router.get('/users', authenticateUser, requireRole('admin'), async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const list = await getAllUsersSafe();
    res.json(list);
  } catch (e) {
    serverErrorResponse(res, 'GET /users', e);
  }
});

router.get('/users/:id', authenticateUser, requireRole('admin'), async (req: AuthenticatedRequest, res: Response) => {
  const idParsed = positiveIntParam.safeParse(req.params.id);
  if (!idParsed.success) {
    return res.status(400).json({ error: 'شناسه کاربر نامعتبر است.' });
  }
  try {
    const rows = await db
      .select({
        id: users.id,
        uid: users.uid,
        username: users.username,
        displayName: users.displayName,
        description: users.description,
        role: users.role,
        phone: users.phone,
        email: users.email,
        createdAt: users.createdAt,
        lastLoginAt: users.lastLoginAt,
      })
      .from(users)
      .where(eq(users.id, idParsed.data));

    const row = rows[0];
    if (!row) return res.status(404).json({ error: 'کاربر یافت نشد.' });

    const role = (row.role as UserRole) || 'pending';
    res.json({
      id: row.id,
      uid: row.uid,
      username: row.username,
      displayName: row.displayName,
      description: row.description,
      role,
      roleLabel: ROLE_LABELS_FA[role] || role,
      phone: decryptSensitive(row.phone),
      email: decryptSensitive(row.email),
      createdAt: row.createdAt,
      lastLoginAt: row.lastLoginAt,
    });
  } catch (e) {
    serverErrorResponse(res, 'GET /users/:id', e);
  }
});

router.put('/users/:id', authenticateUser, requireRole('admin'), async (req: AuthenticatedRequest, res: Response) => {
  const idParsed = positiveIntParam.safeParse(req.params.id);
  if (!idParsed.success) {
    return res.status(400).json({ error: 'شناسه کاربر نامعتبر است.' });
  }

  const parsed = safeUserUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'اطلاعات کاربر نامعتبر است.' });
  }

  try {
    const target = await findUserById(idParsed.data);
    if (!target) return res.status(404).json({ error: 'کاربر یافت نشد.' });

    if (
      (parsed.data.role === 'developer' || target.role === 'developer') &&
      req.user?.role !== 'developer'
    ) {
      return res.status(403).json({ error: 'تغییر یا اعطای نقش توسعه‌دهنده مجاز نیست.' });
    }

    if (parsed.data.role && parsed.data.role !== 'admin' && target.role === 'admin') {
      const admins = await db.select({ id: users.id }).from(users).where(eq(users.role, 'admin'));
      if (admins.length <= 1) {
        return res.status(400).json({ error: 'حداقل یک مدیر ارشد باید در سامانه باقی بماند.' });
      }
    }

    const updatePatch: Record<string, any> = {};
    if (parsed.data.displayName !== undefined) updatePatch.displayName = parsed.data.displayName;
    if (parsed.data.description !== undefined) updatePatch.description = parsed.data.description;
    if (parsed.data.role !== undefined) updatePatch.role = parsed.data.role;
    if (parsed.data.phone !== undefined) {
      updatePatch.phone = encryptSensitive(parsed.data.phone || null);
      updatePatch.phoneHash = createBlindIndex(parsed.data.phone || null);
    }
    if (parsed.data.email !== undefined) {
      const cleanEmail = parsed.data.email ? parsed.data.email.trim().toLowerCase() : null;
      updatePatch.email = encryptSensitive(cleanEmail);
      updatePatch.emailHash = createBlindIndex(cleanEmail);
    }

    if (Object.keys(updatePatch).length > 0) {
      await db.update(users).set(updatePatch).where(eq(users.id, idParsed.data));
      await addServerAuditLog('update', 'users', `Updated user profile/role ID: ${idParsed.data}`, req.user?.username);
    }
    res.json({ success: true });
  } catch (e) {
    serverErrorResponse(res, 'PUT /users/:id', e);
  }
});

router.delete('/users/:id', authenticateUser, requireRole('admin'), async (req: AuthenticatedRequest, res: Response) => {
  const idParsed = positiveIntParam.safeParse(req.params.id);
  if (!idParsed.success) {
    return res.status(400).json({ error: 'شناسه کاربر نامعتبر است.' });
  }
  try {
    const target = await findUserById(idParsed.data);
    if (!target) return res.status(404).json({ error: 'کاربر یافت نشد.' });
    if (['development', 'management', 'user'].includes(target.username.toLowerCase())) {
      return res.status(403).json({ error: 'حساب‌های اصلی سامانه قابل حذف نیستند.' });
    }
    if (target.id === req.user?.id) {
      return res.status(400).json({ error: 'نمی‌توانید حساب کاربری فعال خود را حذف کنید.' });
    }
    await db.delete(users).where(eq(users.id, idParsed.data));
    await addServerAuditLog('delete', 'users', `Deleted user ID: ${idParsed.data}`, req.user?.username);
    res.json({ success: true });
  } catch (e) {
    serverErrorResponse(res, 'DELETE /users/:id', e);
  }
});

// Global Settings - Authenticated read with sanitized secrets, Admin/Developer only for write
router.get('/settings', authenticateUser, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const raw = await getServerSettings();
    res.json(sanitizeSettingsForClient(raw, req.user?.role));
  } catch (e) {
    serverErrorResponse(res, 'GET /settings', e);
  }
});

router.get('/settings/:id', authenticateUser, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const raw = await getServerSettings();
    res.json(sanitizeSettingsForClient(raw, req.user?.role));
  } catch (e) {
    serverErrorResponse(res, 'GET /settings/:id', e);
  }
});

const settingsPayloadSchema = z.record(z.string(), z.any());

router.post('/settings', authenticateUser, requireRole('admin'), async (req: AuthenticatedRequest, res: Response) => {
  const parsed = settingsPayloadSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'ساختار تنظیمات نامعتبر است.' });
  }
  try {
    await saveServerSettings(parsed.data, req.user?.role);
    await addServerAuditLog('create/update', 'settings', 'Updated global settings', req.user?.username);
    res.json(1);
  } catch (e: any) {
    if (e?.code === 'SETTINGS_VERSION_CONFLICT') {
      return res.status(409).json({ error: e.message, code: e.code });
    }
    serverErrorResponse(res, 'POST /settings', e);
  }
});

router.put('/settings/:id', authenticateUser, requireRole('admin'), async (req: AuthenticatedRequest, res: Response) => {
  const parsed = settingsPayloadSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'ساختار تنظیمات نامعتبر است.' });
  }
  try {
    await saveServerSettings(parsed.data, req.user?.role);
    await addServerAuditLog('update', 'settings', 'Updated global settings', req.user?.username);
    res.json({ success: true });
  } catch (e: any) {
    if (e?.code === 'SETTINGS_VERSION_CONFLICT') {
      return res.status(409).json({ error: e.message, code: e.code });
    }
    serverErrorResponse(res, 'PUT /settings/:id', e);
  }
});

// Contracts completion transaction (Zod + Date Validated)
const completeContractSchema = z.object({
  contract: contractSchema,
  invoice1: invoiceSchema.optional(),
  payment1: paymentSchema.optional(),
  invoice2: invoiceSchema.optional(),
  payment2: paymentSchema.optional(),
});

router.post('/contracts/complete', authenticateUser, requirePermission('contracts'), async (req: AuthenticatedRequest, res: Response) => {
  const parsed = completeContractSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'اطلاعات قرارداد یا فاکتور نامعتبر است.' });
  }

  const { contract, invoice1, payment1, invoice2, payment2 } = parsed.data;
  const normContract = normalizeRecordDatesForWrite(
    contract,
    TABLE_REGISTRY.contracts.dateFields,
    TABLE_REGISTRY.contracts.requiredDateFields,
    true
  );
  if (!normContract.ok) return res.status(400).json({ error: (normContract as { ok: false; error: string }).error });

  const normInv1 = invoice1 ? normalizeRecordDatesForWrite(invoice1, ['dueDate'], [], true) : null;
  if (normInv1 && !normInv1.ok) return res.status(400).json({ error: (normInv1 as { ok: false; error: string }).error });

  const normPay1 = payment1 ? normalizeRecordDatesForWrite(payment1, ['chequeDate'], [], true) : null;
  if (normPay1 && !normPay1.ok) return res.status(400).json({ error: (normPay1 as { ok: false; error: string }).error });

  const normInv2 = invoice2 ? normalizeRecordDatesForWrite(invoice2, ['dueDate'], [], true) : null;
  if (normInv2 && !normInv2.ok) return res.status(400).json({ error: (normInv2 as { ok: false; error: string }).error });

  const normPay2 = payment2 ? normalizeRecordDatesForWrite(payment2, ['chequeDate'], [], true) : null;
  if (normPay2 && !normPay2.ok) return res.status(400).json({ error: (normPay2 as { ok: false; error: string }).error });

  try {
    const result = await db.transaction(async (tx) => {
      const cData = { ...normContract.data };
      delete cData.id;
      const contractResult = await tx.insert(contracts).values(cData as any).returning();
      const contractId = contractResult[0]?.id;
      const resData: Record<string, number | undefined> = { contractId };

      if (normInv1?.ok) {
        const i1Data: any = { ...normInv1.data, contractId };
        delete i1Data.id;
        const r = await tx.insert(invoices).values(i1Data).returning();
        const id = r[0]?.id;
        resData.invoice1Id = id;
        if (normPay1?.ok && id) {
          const p1Data: any = { ...normPay1.data, invoiceId: id, contractId };
          delete p1Data.id;
          const p = await tx.insert(payments).values(p1Data).returning();
          resData.payment1Id = p[0]?.id;
        }
      }

      if (normInv2?.ok) {
        const i2Data: any = { ...normInv2.data, contractId };
        delete i2Data.id;
        const r = await tx.insert(invoices).values(i2Data).returning();
        const id = r[0]?.id;
        resData.invoice2Id = id;
        if (normPay2?.ok && id) {
          const p2Data: any = { ...normPay2.data, invoiceId: id, contractId };
          delete p2Data.id;
          const p = await tx.insert(payments).values(p2Data).returning();
          resData.payment2Id = p[0]?.id;
        }
      }
      return resData;
    });
    await addServerAuditLog('create', 'contracts', `Completed contract transaction ID: ${result.contractId}`, req.user?.username);
    res.json(result);
  } catch (e) {
    serverErrorResponse(res, 'POST /contracts/complete', e);
  }
});

router.delete('/contracts/:id/cascade', authenticateUser, requireRole('admin', 'manager'), async (req: AuthenticatedRequest, res: Response) => {
  const idParsed = positiveIntParam.safeParse(req.params.id);
  if (!idParsed.success) {
    return res.status(400).json({ error: 'شناسه قرارداد نامعتبر است.' });
  }
  const contractId = idParsed.data;
  try {
    await db.transaction(async (tx) => {
      await tx.delete(payments).where(eq(payments.contractId, contractId));
      await tx.delete(invoices).where(eq(invoices.contractId, contractId));
      await tx.delete(contracts).where(eq(contracts.id, contractId));
    });
    await addServerAuditLog('delete', 'contracts', `Cascade deleted contract ID: ${contractId}`, req.user?.username);
    res.json({ success: true });
  } catch (e) {
    serverErrorResponse(res, 'DELETE /contracts/:id/cascade', e);
  }
});

// Full PostgreSQL Snapshot Export / Restore (Admin only)
router.get('/backup/snapshot', authenticateUser, requireRole('admin'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const data: Record<string, any[]> = {};
    for (const [tableName, cfg] of Object.entries(TABLE_REGISTRY)) {
      const rows = await db.select().from(cfg.schema);
      data[tableName] = rows.map((r: any) => serializeRowDatesForRead(r, cfg.dateFields));
    }
    const rawSettings = await getServerSettings();
    data.settings = [sanitizeSettingsForClient(rawSettings, req.user?.role)];
    res.json({
      format: 'real-estate-consultant-pg-backup',
      version: 3,
      createdAt: Date.now(),
      data,
    });
  } catch (e) {
    serverErrorResponse(res, 'GET /backup/snapshot', e);
  }
});

router.use('/media', mediaRouter);
router.use('/matching', matchingRouter);

export default router;
