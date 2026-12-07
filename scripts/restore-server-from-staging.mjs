import { gunzipSync } from 'node:zlib';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const parts = [];
for (let i = 0; i < 32; i++) {
  const p = join(root, '.security-staging', `server.b64.${i}`);
  if (!existsSync(p)) break;
  parts.push(readFileSync(p, 'utf8'));
}
if (!parts.length) {
  console.error('No staging chunks found');
  process.exit(1);
}
const out = join(root, 'server.ts');
writeFileSync(out, gunzipSync(Buffer.from(parts.join(''), 'base64')));
console.log('Restored server.ts from staging chunks →', out, 'bytes', readFileSync(out).length);
