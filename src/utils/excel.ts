export function sanitizeSpreadsheetValue(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  const dangerousPrefixes = ['=', '+', '-', '@', '\t', '\r'];
  if (dangerousPrefixes.some((p) => trimmed.startsWith(p))) {
    return `'${value}`;
  }
  return value;
}
