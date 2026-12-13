import { Router, type Response } from 'express';
import { authenticateUser, requireRole, requirePermission, type AuthenticatedRequest } from '../server/rbac.ts';
import { db } from '../db/index.ts';
import { customers, properties, contracts, invoices, payments, auditLogs } from '../db/schema.ts';

const router = Router();

router.get('/customers', authenticateUser, requirePermission('customers'), async (_req: AuthenticatedRequest, res: Response) => {
  const all = await db.select().from(customers);
  return res.json({ success: true, customers: all });
});

router.post('/customers', authenticateUser, requirePermission('customers'), async (req: AuthenticatedRequest, res: Response) => {
  const { fullName, phone, nationalId, type, notes } = req.body;
  if (!fullName || !phone) {
    return res.status(400).json({ success: false, error: 'نام و شماره تماس مشتری الزامی است.' });
  }
  const inserted = await db.insert(customers).values({
    agencyId: 'default_agency',
    fullName,
    phone,
    nationalId,
    type,
    notes,
    createdAt: Date.now(),
  }).returning();
  return res.status(201).json({ success: true, customer: inserted[0] });
});

router.get('/properties', authenticateUser, requirePermission('properties'), async (_req: AuthenticatedRequest, res: Response) => {
  const all = await db.select().from(properties);
  return res.json({ success: true, properties: all });
});

router.post('/properties', authenticateUser, requirePermission('properties'), async (req: AuthenticatedRequest, res: Response) => {
  const { title, dealType, propertyType, area, neighborhood, price } = req.body;
  if (!title || !dealType || !propertyType || !area || !neighborhood) {
    return res.status(400).json({ success: false, error: 'اطلاعات ملک ناقص است.' });
  }
  const inserted = await db.insert(properties).values({
    agencyId: 'default_agency',
    title,
    dealType,
    propertyType,
    area: Number(area),
    neighborhood,
    price: price ? Number(price) : null,
    createdAt: Date.now(),
  }).returning();
  return res.status(201).json({ success: true, property: inserted[0] });
});

router.get('/contracts', authenticateUser, requirePermission('contracts'), async (_req: AuthenticatedRequest, res: Response) => {
  const all = await db.select().from(contracts);
  return res.json({ success: true, contracts: all });
});

router.get('/invoices', authenticateUser, requirePermission('finance'), async (_req: AuthenticatedRequest, res: Response) => {
  const all = await db.select().from(invoices);
  return res.json({ success: true, invoices: all });
});

router.get('/auditLogs', authenticateUser, requireRole('admin'), async (_req: AuthenticatedRequest, res: Response) => {
  const all = await db.select().from(auditLogs);
  return res.json({ success: true, auditLogs: all });
});

export default router;
