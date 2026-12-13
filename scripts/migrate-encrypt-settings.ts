/**
 * One-shot idempotent migration: encrypt plaintext secrets inside settings JSONB.
 *
 * Usage:
 *   DRY_RUN=true npx tsx scripts/migrate-encrypt-settings.ts
 *   npx tsx scripts/migrate-encrypt-settings.ts
 *
 * Never logs secret values. Safe to re-run.
 */
import 'dotenv/config';
import { eq } from 'drizzle-orm';
import { db } from '../src/db/index.ts';
import { settings as settingsTable } from '../src/db/schema.ts';
import { AUTH_SECRET_FIELDS, encryptSecretsInSettings } from '../src/server/settingsStore.ts';
import { validateProductionSecrets } from '../src/server/crypto.ts';

async function main() {
  const dryRun = process.env.DRY_RUN === 'true' || process.argv.includes('--dry-run');
  validateProductionSecrets();

  const rows = await db.select().from(settingsTable);
  console.log(`[migrate-encrypt-settings] found ${rows.length} settings row(s); dryRun=${dryRun}`);

  for (const row of rows) {
    const data = (row.data && typeof row.data === 'object' ? { ...(row.data as Record<string, any>) } : {}) as Record<
      string,
      any
    >;
    let changed = false;
    for (const field of AUTH_SECRET_FIELDS) {
      const val = data[field];
      if (typeof val === 'string' && val.length > 0 && val.split('.').length !== 3) {
        changed = true;
        console.log(`[migrate-encrypt-settings] row id=${row.id}: field "${field}" will be encrypted (len=${val.length})`);
      }
    }
    if (!changed) {
      console.log(`[migrate-encrypt-settings] row id=${row.id}: already encrypted or no secrets`);
      continue;
    }
    const encrypted = encryptSecretsInSettings(data);
    if (dryRun) {
      console.log(`[migrate-encrypt-settings] row id=${row.id}: dry-run, not written`);
      continue;
    }
    await db
      .update(settingsTable)
      .set({ data: encrypted, updatedAt: Date.now() })
      .where(eq(settingsTable.id, row.id));
    console.log(`[migrate-encrypt-settings] row id=${row.id}: encrypted and saved`);
  }
  console.log('[migrate-encrypt-settings] done');
}

main().catch((err) => {
  console.error('[migrate-encrypt-settings] failed:', err?.message || err);
  process.exit(1);
});
