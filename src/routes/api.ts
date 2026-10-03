import { Router } from 'express';
import mediaRouter from './media.ts';
import matchingRouter from './matching.ts';
import { db } from '../db/index.ts';
import { 
  customers, 
  contracts, 
  invoices, 
  payments, 
  messageLogs, 
  auditLogs, 
  settings, 
  users, 
  properties, 
  areas, 
  propertyImages, 
  propertyMedia, 
  propertyRequests 
} from '../db/schema.ts';
import { and, eq } from 'drizzle-orm';
import { 
  authenticateUser, 
  requireRole, 
  requirePermission,
  type AuthenticatedRequest
} from '../server/rbac.ts';

const router = Router();

const addAuditLog = async (action: string, entity: string, details: string, user: string = 'System', agencyId: string = 'default') => { 
  try { 
    await db.insert(auditLogs).values({ 
      createdAt: Date.now(), 
      action, 
      entity, 
      description: details, 
      entityId: user 
    }); 
  } catch(e) { 
    console.error('Audit Log Error:', e); 
  } 
};

// Generic CRUD helper with optional RBAC guards
const createCrudRoutes = (tableName: string, tableSchema: any, middlewares: any[] = []) => {
  const scoped = (req: AuthenticatedRequest) => Boolean(req.user?.agencyId && Object.prototype.hasOwnProperty.call(tableSchema, 'agencyId'));
  const agencyFilter = (req: AuthenticatedRequest) =>
    scoped(req) ? eq(tableSchema.agencyId, req.user!.agencyId) : undefined;

  router.get(`/${tableName}`, ...middlewares, async (req: AuthenticatedRequest, res) => {
    try {
      const rows = agencyFilter(req)
        ? await db.select().from(tableSchema).where(agencyFilter(req))
        : await db.select().from(tableSchema);
      res.json(rows);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  router.post(`/${tableName}`, ...middlewares, async (req: AuthenticatedRequest, res) => {
    try {
      const body = { ...(req.body || {}) };
      if (scoped(req)) body.agencyId = req.user!.agencyId;
      const result = await db.insert(tableSchema).values(body).returning();
      const actor = req.user?.username || 'Unknown';
      await addAuditLog('create', tableName, `Created record ID: ${result[0]?.id}`, actor, req.user?.agencyId);
      res.json(result[0]?.id);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  router.put(`/${tableName}/:id`, ...middlewares, async (req: AuthenticatedRequest, res) => {
    try {
      const id = parseInt(req.params.id, 10);
      const body = { ...(req.body || {}) };
      if (scoped(req)) delete body.agencyId;
      const result = await db.update(tableSchema)
        .set(body)
        .where(scoped(req) ? and(eq(tableSchema.id, id), agencyFilter(req)) : eq(tableSchema.id, id))
        .returning();
      if (!result.length) return res.status(404).json({ success: false, error: 'رکورد یافت نشد.' });
      const actor = req.user?.username || 'Unknown';
      await addAuditLog('update', tableName, `Updated record ID: ${req.params.id}`, actor, req.user?.agencyId);
      res.json({ success: true });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  router.delete(`/${tableName}/:id`, ...middlewares, async (req: AuthenticatedRequest, res) => {
    try {
      const id = parseInt(req.params.id, 10);
      const result = await db.delete(tableSchema)
        .where(scoped(req) ? and(eq(tableSchema.id, id), agencyFilter(req)) : eq(tableSchema.id, id))
        .returning({ id: tableSchema.id });
      if (!result.length) return res.status(404).json({ success: false, error: 'رکورد یافت نشد.' });
      const actor = req.user?.username || 'Unknown';
      await addAuditLog('delete', tableName, `Deleted record ID: ${req.params.id}`, actor, req.user?.agencyId);
      res.json({ success: true });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });
};

// Standard CRUD tables
createCrudRoutes('customers', customers, [authenticateUser, requirePermission('customers')]);
createCrudRoutes('contracts', contracts, [authenticateUser, requirePermission('contracts')]);
createCrudRoutes('invoices', invoices, [authenticateUser, requirePermission('finance')]);
createCrudRoutes('payments', payments, [authenticateUser, requirePermission('finance')]);
createCrudRoutes('messageLogs', messageLogs, [authenticateUser, requirePermission('correspondence')]);
createCrudRoutes('auditLogs', auditLogs, [authenticateUser, requireRole('admin')]);
createCrudRoutes('properties', properties, [authenticateUser, requirePermission('properties')]);
createCrudRoutes('areas', areas, [authenticateUser, requirePermission('properties')]);
createCrudRoutes('propertyImages', propertyImages, [authenticateUser, requirePermission('properties')]);
createCrudRoutes('propertyMedia', propertyMedia, [authenticateUser, requirePermission('properties')]);
createCrudRoutes('propertyRequests', propertyRequests, [authenticateUser, requirePermission('properties')]);

// Sensitive User Management - strictly admin only
createCrudRoutes('users', users, [authenticateUser, requireRole('admin')]);

// Global Settings - strictly admin only for write operations
router.get('/settings', authenticateUser, requireRole('admin'), async (req: AuthenticatedRequest, res) => { 
  try { 
    const result = await db.select().from(settings).where(and(eq(settings.id, 1), eq(settings.agencyId, req.user!.agencyId))); 
    res.json(result.length > 0 ? result[0].data : null); 
  } catch (e: any) { 
    res.status(500).json({ error: e.message }); 
  } 
});

router.post('/settings', authenticateUser, requireRole('admin'), async (req: AuthenticatedRequest, res) => { 
  try { 
    const result = await db.insert(settings)
      .values({ id: 1, agencyId: req.user!.agencyId, data: req.body })
      .onConflictDoUpdate({ target: settings.id, set: { data: req.body } })
      .returning(); 
    await addAuditLog('create/update', 'settings', 'Updated agency settings', req.user?.username, req.user!.agencyId); 
    res.json(result[0]?.id); 
  } catch (e: any) { 
    res.status(500).json({ error: e.message }); 
  } 
});

router.put('/settings/1', authenticateUser, requireRole('admin'), async (req: AuthenticatedRequest, res) => { 
  try { 
    await db.update(settings).set({ data: req.body }).where(and(eq(settings.id, 1), eq(settings.agencyId, req.user!.agencyId))); 
    await addAuditLog('update', 'settings', 'Updated agency settings', req.user?.username, req.user!.agencyId); 
    res.json({ success: true }); 
  } catch (e: any) { 
    res.status(500).json({ error: e.message }); 
  } 
});

// Contracts completion transaction
router.post('/contracts/complete', authenticateUser, requirePermission('contracts'), async (req: AuthenticatedRequest, res) => {
  const { contract, invoice1, payment1, invoice2, payment2 } = req.body;
  try { 
    const result = await db.transaction(async (tx) => { 
      const contractResult = await tx.insert(contracts).values(contract).returning(); 
      const contractId = contractResult[0]?.id; 
      const resData: any = { contractId };

      if (invoice1) { 
        invoice1.contractId = contractId; 
        const r = await tx.insert(invoices).values(invoice1).returning(); 
        const id = r[0]?.id; 
        resData.invoice1Id = id; 
        if (payment1) { 
          payment1.invoiceId = id; 
          const p = await tx.insert(payments).values(payment1).returning(); 
          resData.payment1Id = p[0]?.id; 
        } 
      }

      if (invoice2) { 
        invoice2.contractId = contractId; 
        const r = await tx.insert(invoices).values(invoice2).returning(); 
        const id = r[0]?.id; 
        resData.invoice2Id = id; 
        if (payment2) { 
          payment2.invoiceId = id; 
          const p = await tx.insert(payments).values(payment2).returning(); 
          resData.payment2Id = p[0]?.id; 
        } 
      } 
      return resData; 
    }); 
    res.json(result); 
  } catch (e: any) { 
    console.error('Transaction failed:', e); 
    res.status(500).json({ error: e.message }); 
  }
});

router.delete('/contracts/:id/cascade', authenticateUser, requireRole('admin', 'manager'), async (req: AuthenticatedRequest, res) => { 
  const contractId = parseInt(req.params.id); 
  try { 
    await db.transaction(async (tx) => { 
      await tx.delete(payments).where(eq(payments.contractId, contractId)); 
      await tx.delete(invoices).where(eq(invoices.contractId, contractId)); 
      await tx.delete(contracts).where(eq(contracts.id, contractId)); 
    }); 
    await addAuditLog('delete', 'contracts', `Cascade deleted contract ID: ${contractId}`, req.user?.username); 
    res.json({ success: true }); 
  } catch (e: any) { 
    res.status(500).json({ error: e.message }); 
  } 
});

router.use('/media', mediaRouter); 
router.use('/matching', matchingRouter);

export default router;
