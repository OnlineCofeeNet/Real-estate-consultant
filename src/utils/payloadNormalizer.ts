import { toEnglishDigits } from './format';

/**
 * Strict payload normalization helpers so forms and API requests never mix
 * `null`, `""`, and `undefined` inconsistently for empty fields.
 *
 * Contract:
 * - Optional string fields: trimmed string or `undefined` (omitted from JSON)
 * - Required string fields: trimmed string (never null/undefined)
 * - Optional number fields: finite positive/non-negative number or `undefined`
 * - Required number fields: finite number (defaults to `fallback`)
 * - String arrays: trimmed non-empty unique values
 */

export function normalizeOptionalString(value: unknown): string | undefined {
  if (value === null || value === undefined) return undefined;
  const trimmed = String(value).trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function normalizeRequiredString(value: unknown, fallback = ''): string {
  if (value === null || value === undefined) return fallback;
  const trimmed = String(value).trim();
  return trimmed.length > 0 ? trimmed : fallback;
}

export function normalizeOptionalPhone(value: unknown): string | undefined {
  const clean = normalizeOptionalString(value);
  if (!clean) return undefined;
  const digits = toEnglishDigits(clean).replace(/[\s\-()]/g, '');
  return digits.length > 0 ? digits : undefined;
}

export function normalizeOptionalNumber(value: unknown, allowZero = false): number | undefined {
  if (value === null || value === undefined || value === '') return undefined;
  const raw = typeof value === 'string' ? toEnglishDigits(value).replace(/[,،\s]/g, '') : value;
  const num = Number(raw);
  if (!Number.isFinite(num)) return undefined;
  if (!allowZero && num === 0) return undefined;
  return num;
}

export function normalizeRequiredNumber(value: unknown, fallback = 0): number {
  if (value === null || value === undefined || value === '') return fallback;
  const raw = typeof value === 'string' ? toEnglishDigits(value).replace(/[,،\s]/g, '') : value;
  const num = Number(raw);
  return Number.isFinite(num) ? num : fallback;
}

export function normalizeStringArray(values: unknown): string[] {
  if (!Array.isArray(values)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of values) {
    const clean = normalizeOptionalString(item);
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      result.push(clean);
    }
  }
  return result;
}

/**
 * Strip keys whose value is `undefined` or `null` consistently so JSON payloads follow one clean schema contract.
 */
export function compactPayload<T extends Record<string, any>>(obj: T): T {
  const out: Record<string, any> = {};
  for (const [key, val] of Object.entries(obj)) {
    if (val === undefined || val === null) continue;
    if (typeof val === 'string') {
      const trimmed = val.trim();
      if (trimmed === '') continue;
      out[key] = trimmed;
    } else if (Array.isArray(val)) {
      out[key] = val.filter((v) => v !== undefined && v !== null && v !== '');
    } else if (typeof val === 'object' && !(val instanceof Date)) {
      out[key] = compactPayload(val);
    } else {
      out[key] = val;
    }
  }
  return out as T;
}

export function normalizeCustomerPayload(input: Record<string, any>) {
  return {
    fullName: normalizeRequiredString(input.fullName),
    nationalId: normalizeOptionalPhone(input.nationalId),
    phone: normalizeOptionalPhone(input.phone) || '',
    phone2: normalizeOptionalPhone(input.phone2),
    birthDate: normalizeOptionalString(input.birthDate),
    contractStartDate: normalizeOptionalString(input.contractStartDate),
    contractEndDate: normalizeOptionalString(input.contractEndDate),
    rentDueDay: normalizeOptionalNumber(input.rentDueDay),
    rentPaymentDate: normalizeOptionalString(input.rentPaymentDate),
    autoSendMessages: Boolean(input.autoSendMessages),
    roles: normalizeStringArray(input.roles),
    customerType: normalizeRequiredString(input.customerType, 'other'),
    hasUncollectedCheque: Boolean(input.hasUncollectedCheque),
    hasDebt: Boolean(input.hasDebt),
    debtAmount: normalizeRequiredNumber(input.debtAmount, 0),
    telegramId: normalizeOptionalString(input.telegramId),
    rubikaId: normalizeOptionalString(input.rubikaId),
    baleId: normalizeOptionalString(input.baleId),
    province: normalizeOptionalString(input.province),
    city: normalizeOptionalString(input.city),
    notes: normalizeOptionalString(input.notes)
  };
}

export function normalizePropertyPayload(input: Record<string, any>) {
  return {
    title: normalizeRequiredString(input.title),
    propertyType: normalizeRequiredString(input.propertyType, 'apartment'),
    transactionType: normalizeRequiredString(input.transactionType, 'sale'),
    status: normalizeRequiredString(input.status, 'available'),
    price: normalizeOptionalNumber(input.price),
    deposit: normalizeOptionalNumber(input.deposit),
    rent: normalizeOptionalNumber(input.rent),
    area: normalizeOptionalNumber(input.area),
    bedrooms: normalizeOptionalNumber(input.bedrooms),
    bathrooms: normalizeOptionalNumber(input.bathrooms),
    floor: normalizeOptionalNumber(input.floor, true),
    totalFloors: normalizeOptionalNumber(input.totalFloors),
    yearBuilt: normalizeOptionalNumber(input.yearBuilt),
    parkingSpaces: normalizeRequiredNumber(input.parkingSpaces, 0),
    province: normalizeOptionalString(input.province),
    city: normalizeOptionalString(input.city),
    neighborhood: normalizeOptionalString(input.neighborhood),
    address: normalizeOptionalString(input.address),
    description: normalizeOptionalString(input.description),
    notes: normalizeOptionalString(input.notes),
    ownerId: normalizeOptionalNumber(input.ownerId),
    source: normalizeRequiredString(input.source, 'agency')
  };
}

export function normalizeContractPayload(input: Record<string, any>) {
  return {
    contractNumber: normalizeRequiredString(input.contractNumber),
    date: normalizeRequiredString(input.date),
    endDate: normalizeOptionalString(input.endDate),
    type: input.type === 'sale' ? ('sale' as const) : ('rent' as const),
    party1Role: normalizeRequiredString(input.party1Role, 'موجر'),
    party2Role: normalizeRequiredString(input.party2Role, 'مستأجر'),
    price: normalizeRequiredNumber(input.price, 0),
    rent: normalizeRequiredNumber(input.rent, 0),
    discountPercent: normalizeRequiredNumber(input.discountPercent, 0),
    discountCode: normalizeOptionalString(input.discountCode),
    party1PaymentMethod: normalizeRequiredString(input.party1PaymentMethod, 'cash'),
    party2PaymentMethod: normalizeRequiredString(input.party2PaymentMethod, 'cash'),
    party1ChequeDate: normalizeOptionalString(input.party1ChequeDate),
    party2ChequeDate: normalizeOptionalString(input.party2ChequeDate),
    rentDueDay: normalizeRequiredNumber(input.rentDueDay, 1),
    agentName: normalizeOptionalString(input.agentName),
    agentPhone: normalizeOptionalPhone(input.agentPhone),
    agentLicenseCode: normalizeOptionalString(input.agentLicenseCode),
    agentCommissionPercent: normalizeOptionalNumber(input.agentCommissionPercent, true),
    showAgentOnInvoice: Boolean(input.showAgentOnInvoice)
  };
}
