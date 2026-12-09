import { db } from '../db/db';
import type { AuditLog, AuditAction, AuditEntity } from '../types';

export interface WriteAuditLogInput {
  action: AuditAction;
  entity: AuditEntity;
  entityId?: string | number;
  description: string;
  before?: unknown;
  after?: unknown;
}

/**
 * Centralized audit trail writer.
 * Keep business actions independent from the UI so future API/cloud sync
 * can consume the same audit events.
 */
export async function writeAuditLog(_input: WriteAuditLogInput): Promise<void> {
  // Authoritative audit events are recorded server-side on API mutations.
}

export async function clearAuditLogs(): Promise<void> {
  await db.auditLogs.clear();
}
