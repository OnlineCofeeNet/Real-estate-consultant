import type { Property } from '../types';

export function normalizePhone(phone?: string): string {
  if (!phone) return '';
  const persianDigits = '۰۱۲۳۴۵۶۷۸۹';
  const arabicDigits = '٠١٢٣٤٥٦٧٨٩';
  let clean = String(phone)
    .replace(/[۰-۹]/g, (d) => String(persianDigits.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(arabicDigits.indexOf(d)));
  clean = clean.replace(/\D/g, '');
  if (clean.startsWith('98') && clean.length === 12) {
    clean = '0' + clean.slice(2);
  }
  if (clean.length === 10 && clean.startsWith('9')) {
    clean = '0' + clean;
  }
  return clean;
}

export function getCoordinatesDistanceMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371e3; // meters
  const rad = Math.PI / 180;
  const φ1 = lat1 * rad;
  const φ2 = lat2 * rad;
  const Δφ = (lat2 - lat1) * rad;
  const Δλ = (lon2 - lon1) * rad;

  const a = Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
            Math.cos(φ1) * Math.cos(φ2) *
            Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export interface DuplicateDetectionResult {
  isDuplicate: boolean;
  matchedProperty?: Property;
  reasons: string[];
}

export function checkDuplicateProperty(
  candidate: Property,
  existingList: Property[],
  currentEditId?: number
): DuplicateDetectionResult {
  const candidateCode = candidate.code?.trim().toLowerCase();
  const candOwnerPhone = normalizePhone(candidate.ownerPhone);
  const candResidentPhone = normalizePhone(candidate.residentPhone);
  const candLat = candidate.latitude ? Number(candidate.latitude) : null;
  const candLng = candidate.longitude ? Number(candidate.longitude) : null;

  for (const existing of existingList) {
    // Ignore self during editing
    if (currentEditId && existing.id === currentEditId) {
      continue;
    }

    const reasons: string[] = [];

    // 1. Check Property Code (شناسه ملک)
    const exCode = existing.code?.trim().toLowerCase();
    if (candidateCode && exCode && candidateCode === exCode) {
      reasons.push(`تطابق شناسه و کد ملک: «${existing.code}»`);
    }

    // 2. Check Owner Phone (تلفن مالک)
    const exOwnerPhone = normalizePhone(existing.ownerPhone);
    if (candOwnerPhone && candOwnerPhone.length >= 8) {
      if (exOwnerPhone && candOwnerPhone === exOwnerPhone) {
        reasons.push(
          `تطابق شماره تماس مالک (${candidate.ownerPhone}) با پرونده ملک قبلی (مالک: ${existing.ownerName || 'ثبت‌شده'})`
        );
      }
      const exResPhone = normalizePhone(existing.residentPhone);
      if (exResPhone && candOwnerPhone === exResPhone) {
        reasons.push(
          `شماره تلفن مالک (${candidate.ownerPhone}) با شماره تماس ساکن این ملک یکسان است.`
        );
      }
    }

    // 3. Check Resident Phone (تلفن ساکن)
    if (candResidentPhone && candResidentPhone.length >= 8) {
      const exResPhone = normalizePhone(existing.residentPhone);
      if (exResPhone && candResidentPhone === exResPhone) {
        reasons.push(
          `تطابق شماره تماس ساکن (${candidate.residentPhone}) با ساکن قبلی: ${existing.residentName || 'نامشخص'}`
        );
      }
      if (exOwnerPhone && candResidentPhone === exOwnerPhone) {
        reasons.push(
          `شماره تماس ساکن با شماره مالک قبلی ملک «${existing.title}» مطابقت دارد.`
        );
      }
    }

    // 4. Check Geographic Location / Coordinates (موقعیت مکانی)
    const exLat = existing.latitude ? Number(existing.latitude) : null;
    const exLng = existing.longitude ? Number(existing.longitude) : null;
    if (candLat && candLng && exLat && exLng && Math.abs(candLat) > 0.01 && Math.abs(candLng) > 0.01) {
      const distance = getCoordinatesDistanceMeters(candLat, candLng, exLat, exLng);
      // If within 25 meters (practically same exact location/building)
      if (distance <= 30) {
        // If floor or unit or transaction is also similar, or exact location
        const sameFloor = candidate.floor != null && existing.floor != null && candidate.floor === existing.floor;
        if (sameFloor) {
          reasons.push(
            `تطابق دقیق موقعیت مکانی (فاصله: ${Math.round(distance)} متر) و یکسانی طبقه (${candidate.floor})`
          );
        } else {
          reasons.push(
            `تطابق موقعیت مکانی و مختصات جغرافیایی (فاصله: کمتر از ${Math.round(distance) + 1} متر)`
          );
        }
      }
    }

    // If we have matched any of the primary criteria
    if (reasons.length > 0) {
      return {
        isDuplicate: true,
        matchedProperty: existing,
        reasons,
      };
    }
  }

  return { isDuplicate: false, reasons: [] };
}
