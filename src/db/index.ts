import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';
import { getCleanEnv } from '../server/env.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

const isProduction = process.env.NODE_ENV === 'production';
const useMockDatabase = process.env.DB_MOCK === 'true';

if (isProduction && useMockDatabase) {
  throw new Error('DB_MOCK=true is not allowed in production. Configure PostgreSQL instead.');
}

function getValidDatabaseUrl(): string | undefined {
  const raw = getCleanEnv('DATABASE_URL');
  if (!raw || !/^postgres(ql)?:\/\//i.test(raw)) {
    return undefined;
  }
  try {
    const parsed = new URL(raw);
    if (!parsed.hostname) return undefined;
    return raw;
  } catch {
    return undefined;
  }
}

function parsePositiveInt(name: string, fallback: number): number {
  const raw = getCleanEnv(name);
  if (!raw) return fallback;
  const num = Number(raw);
  return Number.isFinite(num) && num > 0 ? num : fallback;
}

export const createPool = () => {
  if (useMockDatabase) return undefined;

  if (!global._postgresPool) {
    const databaseUrl = getValidDatabaseUrl();
    const host = getCleanEnv('SQL_HOST') || 'localhost';
    const ssl = process.env.SQL_SSL === 'false' ? undefined : { rejectUnauthorized: false };
    const max = parsePositiveInt('SQL_POOL_MAX', 10);

    global._postgresPool = databaseUrl
      ? new Pool({
          connectionString: databaseUrl,
          max,
          ssl,
        })
      : new Pool({
          host,
          port: parsePositiveInt('SQL_PORT', 5432),
          user: getCleanEnv('SQL_USER') || 'postgres',
          password: getCleanEnv('SQL_PASSWORD') || '',
          database: getCleanEnv('SQL_DB_NAME') || 'postgres',
          max,
          ssl,
        });

    global._postgresPool.on('error', (err) => {
      const msg = err?.message || '';
      if (
        msg.includes('Connection terminated unexpectedly') ||
        msg.includes('ECONNRESET') ||
        msg.includes('ETIMEDOUT') ||
        msg.includes('EOF')
      ) {
        console.warn('Notice: Idle PostgreSQL client connection terminated (pool will auto-reconnect).');
        return;
      }
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }

  return global._postgresPool;
};

const createMockDatabase = (): NodePgDatabase<typeof schema> => {
  const noOp = {
    findMany: async () => [],
    findFirst: async () => null,
    findUnique: async () => null,
    create: async (d: any) => d?.data ?? {},
    update: async (d: any) => d?.data ?? {},
    delete: async () => ({}),
  };

  return new Proxy({} as NodePgDatabase<typeof schema>, {
    get: (_, prop) =>
      prop === 'query'
        ? new Proxy({}, { get: () => noOp })
        : async () => [],
  });
};

export const db: NodePgDatabase<typeof schema> = useMockDatabase
  ? createMockDatabase()
  : drizzle(createPool()!, { schema });

export async function checkDatabaseHealth(): Promise<{ ok: boolean; latencyMs: number; mode: 'postgres' | 'mock'; error?: string }> {
  if (useMockDatabase) {
    return { ok: true, latencyMs: 0, mode: 'mock' };
  }

  const pool = createPool();
  const started = Date.now();
  try {
    await pool!.query('SELECT 1');
    return { ok: true, latencyMs: Date.now() - started, mode: 'postgres' };
  } catch (error: any) {
    return { ok: false, latencyMs: Date.now() - started, mode: 'postgres', error: 'PostgreSQL health check failed' };
  }
}
