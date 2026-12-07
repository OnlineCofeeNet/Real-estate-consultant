import moment from 'moment-jalaali';

export function normalizePersianDigits(value: string): string {
  return value
    .replace(/[۰-۹]/g, (d) => '0123456789'['۰۱۲۳۴۵۶۷۸۹'.indexOf(d)])
    .replace(/[٠-٩]/g, (d) => '0123456789'['٠١٢٣٤٥٦٧٨٩'.indexOf(d)])
    .trim();
}

/**
 * Parses and validates either a Jalali date (e.g. 1404/01/15 or 1404-01-15)
 * or a Gregorian ISO date (e.g. 2025-04-04) using moment-jalaali.
 * Returns canonical PostgreSQL date string (YYYY-MM-DD) or null when empty.
 * Throws an error with a Persian message if a non-empty string is not a valid calendar date.
 */
export function parseToPostgresDate(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const raw = normalizePersianDigits(String(value));
  if (!raw) return null;

  // Handle ISO timestamp prefix (e.g. 2025-04-04T...)
  const isoPrefix = raw.match(/^(\d{4}-\d{2}-\d{2})T/);
  const candidate = isoPrefix ? isoPrefix[1] : raw;

  const yearMatch = candidate.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
  if (!yearMatch) {
    throw new Error(`فرمت تاریخ نامعتبر است: «${raw}». فرمت مجاز ۱۴۰۴/۰۱/۱۵ یا YYYY-MM-DD است.`);
  }

  const yearNum = Number(yearMatch[1]);
  const slashNormalized = `${yearMatch[1]}/${yearMatch[2].padStart(2, '0')}/${yearMatch[3].padStart(2, '0')}`;
  const dashNormalized = `${yearMatch[1]}-${yearMatch[2].padStart(2, '0')}-${yearMatch[3].padStart(2, '0')}`;

  if (yearNum >= 1200 && yearNum <= 1600) {
    const jm = moment(slashNormalized, 'jYYYY/jMM/jDD', true);
    if (!jm.isValid()) {
      throw new Error(`تاریخ شمسی نامعتبر است: «${raw}».`);
    }
    return jm.format('YYYY-MM-DD');
  }

  if (yearNum >= 1900 && yearNum <= 2200) {
    const gm = moment(dashNormalized, 'YYYY-MM-DD', true);
    if (!gm.isValid()) {
      throw new Error(`تاریخ میلادی نامعتبر است: «${raw}».`);
    }
    return gm.format('YYYY-MM-DD');
  }

  throw new Error(`محدوده سال تاریخ نامعتبر است: «${raw}».`);
}

/**
 * Formats a PostgreSQL date value (YYYY-MM-DD or Date) into canonical Jalali string (jYYYY/jMM/jDD)
 * so Persian UI modules and date filters continue working cleanly.
 */
export function formatPostgresDateToJalali(value: unknown): string | undefined {
  if (value === null || value === undefined || value === '') return undefined;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return undefined;
    return moment(value).format('jYYYY/jMM/jDD');
  }
  const raw = normalizePersianDigits(String(value));
  if (!raw) return undefined;

  const mIso = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (mIso) {
    const year = Number(mIso[1]);
    if (year >= 1200 && year <= 1600) {
      return `${mIso[1]}/${mIso[2]}/${mIso[3]}`;
    }
    const gm = moment(`${mIso[1]}-${mIso[2]}-${mIso[3]}`, 'YYYY-MM-DD', true);
    if (gm.isValid()) return gm.format('jYYYY/jMM/jDD');
  }

  const jm = moment(raw.replace(/-/g, '/'), 'jYYYY/jMM/jDD', true);
  if (jm.isValid()) return jm.format('jYYYY/jMM/jDD');

  return raw;
}

export function tryParseToPostgresDate(value: unknown): { ok: true; value: string | null } | { ok: false; error: string } {
  try {
    return { ok: true, value: parseToPostgresDate(value) };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'تاریخ نامعتبر است.' };
  }
}

export function todayPostgresDate(): string {
  return moment().format('YYYY-MM-DD');
}
