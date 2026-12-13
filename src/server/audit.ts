import { db } from '../db/index.ts';
import { auditLogs } from '../db/schema.ts';

export async function addServerAuditLog(
  action: string,
  entity: string,
  description: string,
  username?: string,
  agencyId = 'default_agency',
  ip?: string,
  userAgent?: string
): Promise<void> {
  try {
    await db.insert(auditLogs).values({
      action,
      entity,
      description,
      username: username || 'system',
      agencyId,
      ip: ip || '127.0.0.1',
      userAgent: userAgent || 'server-internal',
      createdAt: Date.now(),
    });
  } catch (error) {
    console.error('Failed to record audit log:', error);
    if (process.env.NODE_ENV === 'production' && ['auth', 'backup', 'role_change', 'dev_console', 'messaging'].includes(entity)) {
      throw new Error(`CRITICAL: Audit log recording failed for security-sensitive entity '${entity}': ${error}`);
    }
  }
}
