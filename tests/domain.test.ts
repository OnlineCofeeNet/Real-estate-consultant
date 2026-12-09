import { randomBytes } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';

process.env.VITEST = 'true';
process.env.AUTH_SECRET = 'domain-test-auth-secret-32-chars-minimum-12345';
process.env.DATA_ENCRYPTION_KEY = 'domain-test-data-key-32-chars-minimum-67890';
process.env.DB_MOCK = 'true';

vi.mock('../src/db/index.ts', () => ({
  db: {},
  createPool: () => undefined,
  checkDatabaseHealth: async () => ({ ok: true, latencyMs: 1, mode: 'mock' }),
}));

import { scorePropertyAgainstRequest, rankMatches, buildPublicPropertyMessage } from '../src/services/matching.ts';
import { parseToPostgresDate, formatPostgresDateToJalali, tryParseToPostgresDate, normalizePersianDigits } from '../src/utils/dateValidation.ts';
import { createToken, verifyToken, hashPassword, verifyPassword, hasPermission } from '../src/server/rbac.ts';
import { hashPatternCode, verifyPatternCode } from '../src/server/settingsStore.ts';
import type { Property, PropertyRequest } from '../src/types.ts';

describe('Domain Logic & Core Utilities', () => {
  describe('Jalali/Gregorian Date Validation', () => {
    it('normalizes Persian/Arabic digits and parses valid Jalali dates to canonical PostgreSQL YYYY-MM-DD', () => {
      expect(normalizePersianDigits('۱۴۰۴/۰۱/۱۵')).toBe('1404/01/15');
      expect(parseToPostgresDate('۱۴۰۴/۰۱/۱۵')).toBe('2025-04-04');
      expect(parseToPostgresDate('2025-04-04')).toBe('2025-04-04');
      expect(formatPostgresDateToJalali('2025-04-04')).toBe('1404/01/15');
    });

    it('rejects invalid Jalali calendar dates (such as Esfand 31 or invalid months)', () => {
      const invalid = tryParseToPostgresDate('1404/12/31');
      expect(invalid.ok).toBe(false);
      const invalidMonth = tryParseToPostgresDate('1404/13/01');
      expect(invalidMonth.ok).toBe(false);
      expect(parseToPostgresDate('')).toBeNull();
    });
  });

  describe('RBAC Token, Password & Pattern Hashing', () => {
    it('creates, verifies, and rejects tampered HMAC session tokens', () => {
      const token = createToken({ userId: 42, username: 'ManagerOne', role: 'manager' });
      const payload = verifyToken(token);
      expect(payload).not.toBeNull();
      expect(payload?.userId).toBe(42);
      expect(payload?.username).toBe('managerone');
      expect(payload?.role).toBe('manager');

      const tampered = token.slice(0, -1) + (token.endsWith('a') ? 'b' : 'a');
      expect(verifyToken(tampered)).toBeNull();
    });

    it('hashes and verifies PBKDF2 passwords and scrypt pattern codes in constant time', () => {
      const salt = randomBytes(16).toString('base64');
      const digest = hashPassword('Faraz#2026', salt);
      expect(verifyPassword('Faraz#2026', salt, digest)).toBe(true);
      expect(verifyPassword('Wrong#2026', salt, digest)).toBe(false);

      const patternHash = hashPatternCode('1-2-5-8-9');
      expect(patternHash.startsWith('pattern:v1:')).toBe(true);
      expect(verifyPatternCode('1-2-5-8-9', patternHash)).toBe(true);
      expect(verifyPatternCode('1-2-3-6-9', patternHash)).toBe(false);
      // Legacy plaintext pattern compatibility
      expect(verifyPatternCode('1-4-7-8', '1-4-7-8')).toBe(true);
    });

    it('enforces granular RBAC role permissions', () => {
      expect(hasPermission('developer', 'developer')).toBe(true);
      expect(hasPermission('admin', 'backup')).toBe(true);
      expect(hasPermission('admin', 'developer')).toBe(false);
      expect(hasPermission('agent', 'properties')).toBe(true);
      expect(hasPermission('agent', 'finance')).toBe(false);
      expect(hasPermission('accountant', 'finance')).toBe(true);
      expect(hasPermission('pending', 'dashboard')).toBe(false);
    });
  });

  describe('Property Matching & Messaging Formatter', () => {
    const baseProperty: Property = {
      id: 10,
      code: 'P-104',
      title: 'آپارتمان ۱۴۰ متری نوساز سعادت‌آباد',
      propertyType: 'apartment',
      transactionType: 'sale',
      status: 'available',
      price: 18_000_000_000,
      area: 140,
      bedrooms: 3,
      address: 'تهران، سعادت‌آباد، بلوار دریا',
      features: ['آسانسور', 'پارکینگ', 'انباری'],
      listedAt: Date.now(),
      createdAt: Date.now(),
    };

    const saleRequest: PropertyRequest = {
      id: 5,
      customerName: 'خریدار نمونه',
      transactionType: 'sale',
      propertyType: 'apartment',
      status: 'open',
      minPrice: 15_000_000_000,
      maxPrice: 20_000_000_000,
      minArea: 120,
      maxArea: 160,
      minBedrooms: 3,
      preferredAreas: ['سعادت‌آباد'],
      features: ['آسانسور', 'پارکینگ'],
      createdAt: Date.now(),
    };

    it('scores matching sale apartment highly and rejects incompatible rent vs sale deals', () => {
      const goodMatch = scorePropertyAgainstRequest(baseProperty, saleRequest);
      expect(goodMatch.score).toBeGreaterThanOrEqual(80);
      expect(goodMatch.tier).toMatch(/excellent|good/);

      const rentProperty: Property = {
        ...baseProperty,
        id: 11,
        transactionType: 'rent',
        price: undefined,
        deposit: 1_500_000_000,
        rent: 40_000_000,
      };
      const ranked = rankMatches([rentProperty, baseProperty], saleRequest);
      expect(ranked).toHaveLength(1);
      expect(ranked[0].property.id).toBe(10);
    });

    it('formats public property messages with custom agency currency unit', () => {
      const msg = buildPublicPropertyMessage(baseProperty, {
        name: 'املاک فراز',
        phone: '02188001122',
        currency: 'تومان',
      });
      expect(msg).toContain('P-104');
      expect(msg).toContain('تومان');
      expect(msg).toContain('املاک فراز');
    });
  });
});
