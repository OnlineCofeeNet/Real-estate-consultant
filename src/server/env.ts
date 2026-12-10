/**
 * Reads an environment variable and filters out empty strings or self-referential
 * placeholder values (e.g. `DATABASE_URL="DATABASE_URL"`) injected by container templates.
 */
export function getCleanEnv(name: string): string | undefined {
  const raw = process.env[name]?.trim();
  if (!raw || raw === name || raw === `\${${name}}`) return undefined;
  return raw;
}
