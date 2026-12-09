import { defineConfig } from 'drizzle-kit';
import * as dotenv from 'dotenv';

dotenv.config();

function getCleanEnv(name: string): string | undefined {
  const raw = process.env[name]?.trim();
  if (!raw || raw === name) return undefined;
  return raw;
}

function getValidDatabaseUrl(): string | undefined {
  const raw = getCleanEnv('DATABASE_URL');
  if (!raw || !/^postgres(ql)?:\/\//i.test(raw)) return undefined;
  try {
    const parsed = new URL(raw);
    return parsed.hostname ? raw : undefined;
  } catch {
    return undefined;
  }
}

const databaseUrl = getValidDatabaseUrl();
const sqlHost = getCleanEnv('SQL_HOST');
const sqlDbName = getCleanEnv('SQL_DB_NAME');
const user = getCleanEnv('SQL_ADMIN_USER') || getCleanEnv('SQL_USER');
const password = getCleanEnv('SQL_ADMIN_PASSWORD') || getCleanEnv('SQL_PASSWORD');
const portRaw = Number(getCleanEnv('SQL_PORT'));
const sqlPort = Number.isFinite(portRaw) && portRaw > 0 ? portRaw : 5432;

if (!databaseUrl) {
  if (!sqlHost) {
    throw new Error('DATABASE_URL or SQL_HOST must be set in environment variables.');
  }
  if (!sqlDbName) {
    throw new Error('DATABASE_URL or SQL_DB_NAME must be set in environment variables.');
  }
  if (!user) {
    throw new Error('DATABASE_URL or SQL_ADMIN_USER/SQL_USER must be set in environment variables.');
  }
  if (!password) {
    throw new Error('DATABASE_URL or SQL_ADMIN_PASSWORD/SQL_PASSWORD must be set in environment variables.');
  }
}

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  dbCredentials: databaseUrl
    ? {
        url: databaseUrl,
      }
    : {
        host: sqlHost!,
        port: sqlPort,
        user: user!,
        password: password!,
        database: sqlDbName!,
        ssl: getCleanEnv('SQL_SSL') === 'true' ? 'require' : false,
      },
  verbose: true,
  strict: true,
});
