import { and, eq, or } from 'drizzle-orm';
import { db } from './index.ts';
import { users } from './schema.ts';
import type { UserRole, StoredServerUser } from '../server/rbac.ts';

export type DbUser = StoredServerUser & { agencyId: string };

function toUser(row: any): DbUser {
  return {
    id: Number(row.id),
    agencyId: row.agencyId || 'default',
    username: String(row.username).trim().toLowerCase(),
    passwordHash: row.passwordHash || '',
    salt: row.salt || '',
    role: row.role as UserRole,
    email: row.email || undefined,
    phone: row.phone || undefined,
    securityQuestion1: row.securityQuestion1 || undefined,
    securityAnswer1Hash: row.securityAnswer1Hash || undefined,
    securityQuestion2: row.securityQuestion2 || undefined,
    securityAnswer2Hash: row.securityAnswer2Hash || undefined,
    createdAt: Number(row.createdAt || 0),
    lastLoginAt: row.lastLoginAt == null ? undefined : Number(row.lastLoginAt),
  };
}

export async function findUserById(id: number): Promise<DbUser | null> {
  const rows = await db.select().from(users).where(eq(users.id, id)).limit(1);
  return rows[0] ? toUser(rows[0]) : null;
}

export async function findUserByUsername(username: string): Promise<DbUser | null> {
  const normalized = username.trim().toLowerCase();
  const rows = await db.select().from(users).where(eq(users.username, normalized)).limit(1);
  return rows[0] ? toUser(rows[0]) : null;
}

export async function findUsersByContact(value: string): Promise<DbUser[]> {
  const normalized = value.trim().toLowerCase();
  const phone = normalized.replace(/[^0-9]/g, '');
  const rows = await db.select().from(users).where(or(
    eq(users.email, normalized),
    eq(users.phone, normalized),
    eq(users.phone, phone),
  ));
  return rows.map(toUser);
}

export async function listUsers(agencyId?: string): Promise<DbUser[]> {
  const rows = await db.select().from(users).where(agencyId ? eq(users.agencyId, agencyId) : undefined as any);
  return rows.map(toUser);
}

export async function countUsers(agencyId?: string): Promise<number> {
  const rows = await db.select({ id: users.id }).from(users).where(agencyId ? eq(users.agencyId, agencyId) : undefined as any);
  return rows.length;
}

export async function countAdmins(agencyId?: string): Promise<number> {
  const rows = await db.select({ id: users.id }).from(users).where(
    agencyId ? and(eq(users.agencyId, agencyId), eq(users.role, 'admin')) : eq(users.role, 'admin')
  );
  return rows.length;
}

export async function createUser(input: {
  agencyId: string;
  username: string;
  passwordHash: string;
  salt: string;
  role: UserRole;
  email?: string;
  phone?: string;
  securityQuestion1?: string;
  securityAnswer1Hash?: string;
  securityQuestion2?: string;
  securityAnswer2Hash?: string;
  createdAt: number;
  lastLoginAt?: number;
}): Promise<DbUser> {
  const rows = await db.insert(users).values({
    agencyId: input.agencyId,
    username: input.username.trim().toLowerCase(),
    passwordHash: input.passwordHash,
    salt: input.salt,
    role: input.role,
    email: input.email,
    phone: input.phone,
    securityQuestion1: input.securityQuestion1,
    securityAnswer1Hash: input.securityAnswer1Hash,
    securityQuestion2: input.securityQuestion2,
    securityAnswer2Hash: input.securityAnswer2Hash,
    createdAt: input.createdAt,
    lastLoginAt: input.lastLoginAt,
  }).returning();
  return toUser(rows[0]);
}

export async function updateUser(id: number, patch: Partial<{
  agencyId: string;
  username: string;
  passwordHash: string;
  salt: string;
  role: UserRole;
  email: string | null;
  phone: string | null;
  securityQuestion1: string | null;
  securityAnswer1Hash: string | null;
  securityQuestion2: string | null;
  securityAnswer2Hash: string | null;
  lastLoginAt: number | null;
}>): Promise<DbUser | null> {
  const rows = await db.update(users).set(patch as any).where(eq(users.id, id)).returning();
  return rows[0] ? toUser(rows[0]) : null;
}
