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
import { eq } from 'drizzle-orm';
import { 
  authenticateUser, 
  requireRole, 
  requirePermission,
  getAllUsersSafe,
  type AuthenticatedRequest
} from '../server/rbac.ts';

const router = Router();

/** Never leak internal error details (SQL, column names, stack) to clients. */
function safeError(res: any, e: unknown, status = 500) {
  console.error('[api]', e);
  return res.status(status).json({ error: 'خطای داخلی سرور' });
}

const addAuditLog = async (action: string, entity: string, details: string, user: string = 'System') => { 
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

/**
 * Generic CRUD with mandatory RBAC middlewares.
 * Callers MUST pass authenticateUser + permission/role guards.
 */
const createCrudRoutes = (tableName: string, tableSchema: any, middlewares: any[] = []) => {
  if (!middlewares.length) {
    throw new Error(`createCrudRoutes('${tableName}'): middlewares required (authenticateUser + permission)`);
  }

  router.get(`/${tableName}`, ...middlewares, async (_req, res) => { 
    try { 
      res.json(await db.select().from(tableSchema)); 
    } catch (e: any) { 
      safeError(res, e); 
    } 
  });

  router.post(`/${tableName}`, ...middlewares, async (req: AuthenticatedRequest, res) => { 
    try { 
      // Strip privileged fields that clients must never set directly
      const body = { ...req.body };
      delete body.id;
      delete body.passwordHash;
      delete body.salt;
      delete body.role;
      delete body.agencyId;

      const result = await db.insert(tableSchema).values(body).returning(); 
      const actor = req.user?.username || 'Unknown';
      await addAuditLog('create', tableName, `Created record ID: ${result[0]?.id}`, actor); 
      res.json(result[0]?.id); 
    } catch (e: any) { 
      safeError(res, e); 
    } 
  });

  router.put(`/${tableName}/:id`, ...middlewares, async (req: AuthenticatedRequest, res) => { 
    try { 
      const body = { ...req.body };
      delete body.id;
      delete body.passwordHash;
      delete body.salt;
      delete body.role;
      delete body.agencyId;

      await db.update(tableSchema).set(body).where(eq(tableSchema.id, parseInt(req.params.id))); 
      const actor = req.user?.username || 'Unknown';
      await addAuditLog('update', tableName, `Updated record ID: ${req.params.id}`, actor); 
      res.json({ success: true }); 
    } catch (e: any) { 
      safeError(res, e); 
    } 
  });

  router.delete(`/${tableName}/:id`, ...middlewares, async (req: AuthenticatedRequest, res) => { 
    try { 
      await db.delete(tableSchema).where(eq(tableSchema.id, parseInt(req.params.id))); 
      const actor = req.user?.username || 'Unknown';
      await addAuditLog('delete', tableName, `Deleted record ID: ${req.params.id}`, actor); 
      res.json({ success: true }); 
    } catch (e: any) { 
      safeError(res, e); 
    } 
  });
};

// ---- Domain tables: always behind auth + permission ----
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

// Users: NEVER expose passwordHash/salt via generic CRUD.
// Read via getAllUsersSafe only; writes go through dedicated auth routes.
router.get('/users', authenticateUser, requireRole('admin'), async (_req, res) => {
  try {
    const list = await getAllUsersSafe();
    res.json(list);
  } catch (e: any) {
    safeError(res, e);
  }
});

// Global Settings - strictly admin only for write operations
router.get('/settings', authenticateUser, async (_req, res) => { 
  try { 
    const result = await db.select().from(settings).where(eq(settings.id, 1)); 
    res.json(result.length > 0 ? result[0].data : null); 
  } catch (e: any) { 
    safeError(res, e); 
  } 
});

router.post('/settings', authenticateUser, requireRole('admin'), async (req: AuthenticatedRequest, res) => { 
  try { 
    const result = await db.insert(settings)
      .values({ id: 1, data: req.body })
      .onConflictDoUpdate({ target: settings.id, set: { data: req.body } })
      .returning(); 
    await addAuditLog('create/update', 'settings', 'Updated global settings', req.user?.username); 
    res.json(result[0]?.id); 
  } catch (e: any) { 
    safeError(res, e); 
  } 
});

router.put('/settings/1', authenticateUser, requireRole('admin'), async (req: AuthenticatedRequest, res) => { 
  try { 
    await db.update(settings).set({ data: req.body }).where(eq(settings.id, 1)); 
    await addAuditLog('update', 'settings', 'Updated global settings', req.user?.username); 
    res.json({ success: true }); 
  } catch (e: any) { 
    safeError(res, e); 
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
    safeError(res, e); 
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
    safeError(res, e); 
  } 
});

router.use('/media', mediaRouter); 
router.use('/matching', matchingRouter);

export default router;
