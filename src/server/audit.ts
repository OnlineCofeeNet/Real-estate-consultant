import { db } from '../db/index.ts';
import { auditLogs } from '../db/schema.ts';

export async function addServerAuditLog(
  action: string,
  entity: string,
  description: string,
  actor: string = 'System',
  extra?: { before?: unknown; after?: unknown; agencyId?: string }
): Promise<void> {
  try {
    await db.insert(auditLogs).values({
      agencyId: extra?.agencyId || 'default_agency',
      createdAt: Date.now(),
      action,
      entity,
      entityId: actor,
      description,
      ...(extra?.before !== undefined ? { before: extra.before } : {}),
      ...(extra?.after !== undefined ? { after: extra.after } : {}),
    });
  } catch (error) {
    console.error('[Server Audit Log Error]:', error);
  }
}
