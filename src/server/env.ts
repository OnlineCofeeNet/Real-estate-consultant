export function getCleanEnv(name: string): string | undefined {
  const val = process.env[name];
  if (!val || typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  if (!trimmed || trimmed === name) return undefined;
  return trimmed;
}
