import { useEffect, useState } from 'react';
import axios from 'axios';

export interface ProvinceCities {
  province: string;
  cities: string[];
}

export interface StaticReferenceData {
  version: string;
  provinces: ProvinceCities[];
  cities: string[];
  banks: string[];
  documentTypes: string[];
  propertyFeatures: string[];
}

const CACHE_KEY = 'amlak_static_reference_cache_v1';
const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

// Fallback data embedded once for offline resilience; live source is fetched once & cached from /api/static/reference-data
const FALLBACK_REFERENCE_DATA: StaticReferenceData = {
  version: '2026.1',
  provinces: [
    { province: 'تهران', cities: ['تهران', 'شمیرانات', 'پردیس', 'لواسان', 'دماوند', 'شهریار', 'اسلامشهر', 'ورامین', 'رباط‌کریم', 'پاکدشت'] },
    { province: 'البرز', cities: ['کرج', 'فردیس', 'مهرشهر', 'هشتگرد', 'محمدشهر', 'ماهدشت', 'طالقان'] },
    { province: 'اصفهان', cities: ['اصفهان', 'کاشان', 'خمینی‌شهر', 'نجف‌آباد', 'شاهین‌شهر', 'فولادشهر', 'سپاهان‌شهر'] },
    { province: 'فارس', cities: ['شیراز', 'صدرا', 'مرودشت', 'جهرم', 'فسا', 'لار'] },
    { province: 'خراسان رضوی', cities: ['مشهد', 'نیشابور', 'سبزوار', 'طرقبه', 'شاندیز', 'تربت حیدریه'] },
    { province: 'آذربایجان شرقی', cities: ['تبریز', 'سهند', 'مراغه', 'مرند', 'اهر'] },
    { province: 'مازندران', cities: ['ساری', 'بابل', 'آمل', 'قائم‌شهر', 'نوشهر', 'چالوس', 'رامسر', 'تنکابن', 'بابلسر', 'متل‌قو'] },
    { province: 'گیلان', cities: ['رشت', 'بندر انزلی', 'لاهیجان', 'لنگرود', 'تالش', 'ماسال'] },
    { province: 'خوزستان', cities: ['اهواز', 'آبادان', 'دزفول', 'ماهشهر', 'خرمشهر'] },
    { province: 'قم', cities: ['قم', 'پردیسان'] },
    { province: 'کرمان', cities: ['کرمان', 'رفسنجان', 'سیرجان'] },
    { province: 'یزد', cities: ['یزد', 'میبد', 'اردکان'] },
    { province: 'هرمزگان', cities: ['بندرعباس', 'کیش', 'قشم'] },
    { province: 'آذربایجان غربی', cities: ['ارومیه', 'خوی', 'مهاباد'] },
    { province: 'همدان', cities: ['همدان', 'ملایر', 'نهاوند'] },
    { province: 'مرکزی', cities: ['اراک', 'ساوه', 'خمین'] },
    { province: 'قزوین', cities: ['قزوین', 'الوند'] },
    { province: 'گلستان', cities: ['گرگان', 'گنبد کاووس', 'کردکوی'] }
  ],
  cities: [],
  banks: [
    'بانک ملی ایران', 'بانک ملت', 'بانک صادرات ایران', 'بانک تجارت', 'بانک سپه',
    'بانک سامان', 'بانک پاسارگاد', 'بانک پارسیان', 'بانک آینده', 'بانک کشاورزی',
    'بانک مسکن', 'بانک رفاه کارگران', 'بانک شهر', 'بانک اقتصاد نوین', 'بانک کارآفرین',
    'بانک سینا', 'بانک دی', 'بانک گردشگری', 'بانک خاورمیانه', 'بانک سرمایه',
    'بانک قرض‌الحسنه مهر ایران', 'بانک قرض‌الحسنه رسالت', 'پست بانک ایران',
    'موسسه اعتباری ملل', 'موسسه اعتباری نور'
  ],
  documentTypes: ['تک برگ', 'منگوله‌دار', 'قولنامه‌ای', 'وکالتی', 'اوقافی', 'تعاونی', 'مشارکتی', 'مشاع'],
  propertyFeatures: ['آسانسور', 'پارکینگ', 'انباری', 'تراس / بالکن', 'لابی', 'سرایداری', 'استخر / سونا', 'روف‌گاردن', 'پکیج', 'کولر گازی']
};
FALLBACK_REFERENCE_DATA.cities = Array.from(new Set(FALLBACK_REFERENCE_DATA.provinces.flatMap((p) => p.cities)));

let memoryCache: { data: StaticReferenceData; cachedAt: number } | null = null;
let inFlightPromise: Promise<StaticReferenceData> | null = null;

function readStorageCache(): { data: StaticReferenceData; cachedAt: number } | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed?.data &&
      Array.isArray(parsed.data.provinces) &&
      Array.isArray(parsed.data.banks) &&
      typeof parsed.cachedAt === 'number' &&
      Date.now() - parsed.cachedAt < CACHE_TTL_MS
    ) {
      return parsed;
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
}

function writeStorageCache(data: StaticReferenceData): void {
  const entry = { data, cachedAt: Date.now() };
  memoryCache = entry;
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(entry));
  } catch {
    // Ignore quota errors
  }
}

/**
 * Fetch static reference lists (provinces, cities, banks, document types) once
 * and cache in memory + localStorage across mounts and sessions.
 */
export async function getStaticReferenceData(forceRefresh = false): Promise<StaticReferenceData> {
  if (!forceRefresh) {
    if (memoryCache && Date.now() - memoryCache.cachedAt < CACHE_TTL_MS) {
      return memoryCache.data;
    }
    const stored = readStorageCache();
    if (stored) {
      memoryCache = stored;
      return stored.data;
    }
  }

  if (inFlightPromise && !forceRefresh) {
    return inFlightPromise;
  }

  inFlightPromise = axios
    .get('/api/static/reference-data', { timeout: 8000 })
    .then((res) => {
      const payload = res.data?.data;
      if (payload && Array.isArray(payload.provinces) && Array.isArray(payload.banks)) {
        const normalized: StaticReferenceData = {
          ...payload,
          cities: Array.isArray(payload.cities) && payload.cities.length > 0
            ? payload.cities
            : Array.from(new Set(payload.provinces.flatMap((p: ProvinceCities) => p.cities)))
        };
        writeStorageCache(normalized);
        return normalized;
      }
      writeStorageCache(FALLBACK_REFERENCE_DATA);
      return FALLBACK_REFERENCE_DATA;
    })
    .catch(() => {
      writeStorageCache(FALLBACK_REFERENCE_DATA);
      return FALLBACK_REFERENCE_DATA;
    })
    .finally(() => {
      inFlightPromise = null;
    });

  return inFlightPromise;
}

export function getCachedCitiesSync(): string[] {
  if (memoryCache?.data?.cities?.length) return memoryCache.data.cities;
  const stored = readStorageCache();
  if (stored?.data?.cities?.length) {
    memoryCache = stored;
    return stored.data.cities;
  }
  return FALLBACK_REFERENCE_DATA.cities;
}

export function getCachedBanksSync(): string[] {
  if (memoryCache?.data?.banks?.length) return memoryCache.data.banks;
  const stored = readStorageCache();
  if (stored?.data?.banks?.length) {
    memoryCache = stored;
    return stored.data.banks;
  }
  return FALLBACK_REFERENCE_DATA.banks;
}

export function useStaticReferenceData() {
  const [data, setData] = useState<StaticReferenceData>(() => {
    if (memoryCache?.data) return memoryCache.data;
    const stored = readStorageCache();
    if (stored?.data) {
      memoryCache = stored;
      return stored.data;
    }
    return FALLBACK_REFERENCE_DATA;
  });

  useEffect(() => {
    let mounted = true;
    getStaticReferenceData().then((resolved) => {
      if (mounted) setData(resolved);
    });
    return () => {
      mounted = false;
    };
  }, []);

  return data;
}
