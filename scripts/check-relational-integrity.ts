import { createPool } from '../src/db/index.ts';

const pool = createPool();
if (!pool) throw new Error('DB_MOCK is not supported for relational integrity checks.');

const checks = [
  ['invoices -> contracts', 'SELECT COUNT(*)::int AS count FROM invoices i LEFT JOIN contracts c ON c.id=i.contract_id WHERE c.id IS NULL'],
  ['payments -> invoices', 'SELECT COUNT(*)::int AS count FROM payments p LEFT JOIN invoices i ON i.id=p.invoice_id WHERE i.id IS NULL'],
  ['payments -> contracts', 'SELECT COUNT(*)::int AS count FROM payments p LEFT JOIN contracts c ON c.id=p.contract_id WHERE c.id IS NULL'],
  ['property_requests -> customers', 'SELECT COUNT(*)::int AS count FROM property_requests r LEFT JOIN customers c ON c.id=r.customer_id WHERE c.id IS NULL'],
  ['property_shares -> properties', 'SELECT COUNT(*)::int AS count FROM property_shares s LEFT JOIN properties p ON p.id=s.property_id WHERE p.id IS NULL'],
  ['property_shares -> customers', 'SELECT COUNT(*)::int AS count FROM property_shares s LEFT JOIN customers c ON c.id=s.customer_id WHERE c.id IS NULL'],
  ['property_shares -> requests', 'SELECT COUNT(*)::int AS count FROM property_shares s LEFT JOIN property_requests r ON r.id=s.request_id WHERE s.request_id IS NOT NULL AND r.id IS NULL'],
];

let failed = false;
try {
  for (const [name, sql] of checks) {
    const result = await pool.query(sql);
    const count = Number(result.rows[0]?.count || 0);
    console.log(`${name}: ${count} orphaned row(s)`);
    if (count > 0) failed = true;
  }
} finally {
  await pool.end();
}

if (failed) {
  process.exitCode = 1;
  console.error('Relational integrity check failed. Clean orphaned rows before VALIDATE CONSTRAINT.');
} else {
  console.log('Relational integrity check passed.');
}
