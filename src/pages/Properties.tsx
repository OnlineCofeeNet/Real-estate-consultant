import React, { useMemo, useState, useEffect } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import axios from 'axios';
import * as XLSX from 'xlsx';
import { PropertyMediaGallery } from '../components/PropertyMediaGallery';
import {
  Building2, Save, X, MapPin, Home, Banknote, Ruler,
  Car, Hash, FileText, CheckSquare, Plus, Search, Pencil, Trash2, Filter, ImagePlus,
  Bot, RotateCcw, Check, Sparkles, Send, Users, FileSpreadsheet, Download, Infinity as InfinityIcon,
  LayoutGrid, ShieldCheck, Share2, UserCheck, AlertTriangle, Eye
} from 'lucide-react';
import { db, useLiveQuery } from '../db/db';
import type {
  Property, PropertyType, TransactionType, PropertyStatus, PropertyFeature, Customer, AgentProfile
} from '../types';
import { SendPropertyToCustomerModal } from '../components/SendPropertyToCustomerModal';
import { SendPropertyToChannelModal } from '../components/SendPropertyToChannelModal';
import { AutoPropertyBroadcastModal } from '../components/AutoPropertyBroadcastModal';
import { InstagramPropertyPublisherModal } from '../components/InstagramPropertyPublisherModal';
import { ExcelPropertyImportModal } from '../components/ExcelPropertyImportModal';
import { DuplicatePropertyAlertModal } from '../components/DuplicatePropertyAlertModal';
import { PropertyVisibilitySettingsModal } from '../components/PropertyVisibilitySettingsModal';
import { PropertyLocationPicker } from '../components/PropertyLocationPicker';
import { VoiceSpeechToTextButton } from '../components/VoiceSpeechToTextButton';
import { checkDuplicateProperty, type DuplicateDetectionResult } from '../utils/propertyDuplicateChecker';
import { getActiveUser, setActiveUser, ensureDefaultAgents, type ActiveUserState } from '../utils/activeUserManager';
import { DeepSeekAiAssistantModal } from '../components/DeepSeekAiAssistantModal';
import { useDebounce } from '../hooks/useDebounce';
import { useSubmitLock } from '../hooks/useSubmitLock';
import { useStaticReferenceData } from '../utils/staticCache';
import { compactPayload, normalizePropertyPayload } from '../utils/payloadNormalizer';

const DOCUMENT_TYPES = [
  'تک‌برگ',
  'شش‌دانگ',
  'قولنامه‌ای با کد رهگیری',
  'وکالتی',
  'اوقافی',
  'مشاع',
  'بنچاق',
  'سایر'
];

const PROPERTY_TYPES: { value: PropertyType; label: string }[] = [
  { value: 'apartment', label: 'آپارتمان / واحد' },
  { value: 'villa', label: 'ویلا / خانه ویلایی' },
  { value: 'shop', label: 'مغازه / تجاری' },
  { value: 'commercial', label: 'تجاری / پاساژ' },
  { value: 'land', label: 'زمین / کلنگی' },
  { value: 'office', label: 'دفتر کار / اداری' },
  { value: 'workshop', label: 'کارگاه' },
  { value: 'factory', label: 'کارخانه / صنعتی' },
  { value: 'warehouse', label: 'انبار / سوله' },
  { value: 'other', label: 'سایر' },
];

const TRANSACTION_TYPES: { value: TransactionType; label: string }[] = [
  { value: 'sale', label: 'فروش' },
  { value: 'rent', label: 'اجاره' },
  { value: 'mortgage', label: 'رهن کامل' },
  { value: 'rent_mortgage', label: 'رهن و اجاره' },
];

const PROPERTY_STATUSES: { value: PropertyStatus; label: string }[] = [
  { value: 'available', label: 'موجود' },
  { value: 'reserved', label: 'رزرو شده' },
  { value: 'sold', label: 'فروخته شده' },
  { value: 'rented', label: 'اجاره رفته' },
  { value: 'archived', label: 'بایگانی' },
];

const FEATURE_OPTIONS: { value: PropertyFeature; label: string }[] = [
  { value: 'elevator', label: 'آسانسور' },
  { value: 'parking', label: 'پارکینگ' },
  { value: 'storage', label: 'انباری' },
  { value: 'balcony', label: 'بالکن / تراس' },
  { value: 'garden', label: 'حیاط / باغ' },
  { value: 'pool', label: 'استخر' },
  { value: 'sauna', label: 'سونا' },
  { value: 'gym', label: 'باشگاه' },
  { value: 'security', label: 'نگهبانی' },
  { value: 'central_heating', label: 'گرمایش مرکزی' },
  { value: 'package', label: 'پکیج' },
  { value: 'cooler', label: 'کولر' },
  { value: 'furnished', label: 'مبله' },
  { value: 'renovated', label: 'بازسازی‌شده' },
  { value: 'corner', label: 'نبش' },
  { value: 'master_room', label: 'اتاق مستر' },
  { value: 'laundry', label: 'لاندری' },
];

const emptyForm: Property = {
  code: '',
  title: '',
  propertyType: 'apartment',
  transactionType: 'sale',
  status: 'available',
  price: undefined,
  deposit: undefined,
  rent: undefined,
  area: undefined,
  bedrooms: undefined,
  bathrooms: undefined,
  floor: undefined,
  totalFloors: undefined,
  yearBuilt: undefined,
  parkingSpaces: 0,
  neighborhood: '',
  address: '',
  latitude: undefined,
  longitude: undefined,
  locationArea: '',
  postalCode: '',
  registeredByAgentId: '',
  registeredByAgentName: '',
  registeredByAgentPhone: '',
  isSharedOnBoard: true,
  publicVisibilitySettings: {
    showPrice: true,
    showExactAddress: false,
    showMapLocation: true,
    showPhotos: true,
    showFeatures: true,
    showAgentContact: true,
  },
  features: [],
  description: '',
  notes: '',
  ownerId: undefined,
  ownerName: '',
  ownerPhone: '',
  residentName: '',
  residentPhone: '',
  createdAt: Date.now(),
};

function generatePropertyCode(): string {
  const year = new Date().getFullYear();
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `P-${year}-${rand}`;
}

function labelOf<T extends string>(list: { value: T; label: string }[], value?: T) {
  return list.find((i) => i.value === value)?.label || value || '—';
}

function formatPrice(n?: number) {
  if (n == null || Number.isNaN(n)) return '—';
  return new Intl.NumberFormat('fa-IR').format(n);
}

export default function Properties() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const editId = searchParams.get('id');
  const mode = searchParams.get('mode');

  const showForm = mode === 'new' || Boolean(editId);

  const properties = useLiveQuery(() => db.properties.toArray()) || [];
  const customers = useLiveQuery(() => db.customers.toArray()) || [];

  const [q, setQ] = useState('');
  const [filterType, setFilterType] = useState<PropertyType | ''>('');
  const [filterTx, setFilterTx] = useState<TransactionType | ''>('');
  const [filterStatus, setFilterStatus] = useState<PropertyStatus | ''>('');
  const [isAdvancedOpen, setIsAdvancedOpen] = useState(false);
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [minDeposit, setMinDeposit] = useState('');
  const [maxDeposit, setMaxDeposit] = useState('');
  const [minRent, setMinRent] = useState('');
  const [maxRent, setMaxRent] = useState('');
  const [minArea, setMinArea] = useState('');
  const [maxArea, setMaxArea] = useState('');
  const [minRooms, setMinRooms] = useState('');
  const [selectedFeatures, setSelectedFeatures] = useState<PropertyFeature[]>([]);
  const [agentFilter, setAgentFilter] = useState('');
  const [primaryThumbs, setPrimaryThumbs] = useState<Record<number, string>>({});
  const [shareModalProperty, setShareModalProperty] = useState<Property | null>(null);
  const [channelModalProperty, setChannelModalProperty] = useState<Property | null>(null);
  const [broadcastModalProperty, setBroadcastModalProperty] = useState<Property | null>(null);
  const [instagramModalProperty, setInstagramModalProperty] = useState<Property | null>(null);
  const [isExcelModalOpen, setIsExcelModalOpen] = useState(false);
  const [visibilityModalProperty, setVisibilityModalProperty] = useState<Property | null>(null);
  const [isDeepSeekAssistantOpen, setIsDeepSeekAssistantOpen] = useState(false);
  const settings = useLiveQuery(() => db.settings.get(1));

  // Active User / Agent State (Requirement 5)
  const [activeUser, setActiveUserState] = useState<ActiveUserState>(getActiveUser());
  const [isSwitchUserModalOpen, setIsSwitchUserModalOpen] = useState(false);
  const [agentsList, setAgentsList] = useState<AgentProfile[]>([]);

  useEffect(() => {
    ensureDefaultAgents().then((list) => setAgentsList(list));
    const handler = (e: any) => {
      setActiveUserState(e.detail || getActiveUser());
    };
    window.addEventListener('active_user_changed', handler);
    return () => window.removeEventListener('active_user_changed', handler);
  }, []);

  const staticRef = useStaticReferenceData();
  const documentTypeOptions = staticRef.documentTypes.length > 0 ? staticRef.documentTypes : DOCUMENT_TYPES;
  const { isLocked, runWithLock } = useSubmitLock();
  const debouncedQ = useDebounce(q, 300);

  // تمام فیلترهای تکمیلی پارامترهای ملک ثبتی
  const [minYearBuilt, setMinYearBuilt] = useState('');
  const [maxYearBuilt, setMaxYearBuilt] = useState('');
  const [minFloor, setMinFloor] = useState('');
  const [maxFloor, setMaxFloor] = useState('');
  const [minParking, setMinParking] = useState('');
  const [minBathrooms, setMinBathrooms] = useState('');
  const [neighborhoodFilter, setNeighborhoodFilter] = useState('');
  const [documentTypeFilter, setDocumentTypeFilter] = useState('');
  const [ownerFilter, setOwnerFilter] = useState('');

  const debouncedNeighborhoodFilter = useDebounce(neighborhoodFilter, 300);
  const debouncedOwnerFilter = useDebounce(ownerFilter, 300);
  const debouncedAgentFilter = useDebounce(agentFilter, 300);

  const handleExportToExcel = () => {
    if (filtered.length === 0) {
      toast.error('هیچ ملکی برای خروجی اکسل یافت نشد');
      return;
    }
    const exportData = filtered.map((p) => ({
      'کد ملک': p.code || '',
      'عنوان ملک': p.title,
      'نوع ملک': labelOf(PROPERTY_TYPES, p.propertyType),
      'نوع معامله': labelOf(TRANSACTION_TYPES, p.transactionType),
      'وضعیت': labelOf(PROPERTY_STATUSES, p.status),
      'قیمت فروش (تومان)': p.price || '',
      'ودیعه / رهن (تومان)': p.deposit || '',
      'اجاره ماهانه (تومان)': p.rent || p.monthlyRent || '',
      'متراژ': p.area || '',
      'تعداد خواب': p.bedrooms || p.rooms || '',
      'طبقه': p.floor != null ? p.floor : '',
      'کل طبقات': p.totalFloors || '',
      'سال ساخت': p.yearBuilt || '',
      'پارکینگ': p.parkingSpaces || 0,
      'محله': p.neighborhood || '',
      'آدرس': p.address || '',
      'نام مالک': p.ownerName || '',
      'تلفن مالک': p.ownerPhone || '',
      'امکانات': Array.isArray(p.features) ? p.features.join('، ') : '',
      'توضیحات': p.description || '',
    }));

    const ws = XLSX.utils.json_to_sheet(exportData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "فهرست املاک");
    XLSX.writeFile(wb, "فهرست_املاک_سامانه.xlsx");
    toast.success(`${filtered.length} ملک با موفقیت به فایل اکسل خروجی گرفته شد`);
  };

  useEffect(() => {
    axios.get('/api/propertyMedia')
      .then(({ data }) => {
        const map: Record<number, string> = {};
        const list = Array.isArray(data) ? data : [];
        const byProp: Record<number, any[]> = {};
        for (const m of list) {
          if (m.type && m.type !== 'image') continue;
          if (!m.propertyId || !m.url) continue;
          (byProp[m.propertyId] ||= []).push(m);
        }
        for (const [pid, arr] of Object.entries(byProp)) {
          const sorted = arr.sort((a, b) => (b.isPrimary ? 1 : 0) - (a.isPrimary ? 1 : 0) || (a.sortOrder || 0) - (b.sortOrder || 0));
          if (sorted[0]) map[Number(pid)] = sorted[0].url;
        }
        setPrimaryThumbs(map);
      })
      .catch(() => {});
  }, []);

  const filtered = useMemo(() => {
    const query = debouncedQ.trim().toLowerCase();
    return properties
      .filter((p) => {
        if (filterType && p.propertyType !== filterType) return false;
        if (filterTx && p.transactionType !== filterTx) return false;
        if (filterStatus && p.status !== filterStatus) return false;

        // Min & Max Area
        if (minArea && (p.area == null || p.area < Number(minArea))) return false;
        if (maxArea && (p.area == null || p.area > Number(maxArea))) return false;

        // Min & Max Price
        if (minPrice && (p.price == null || p.price < Number(minPrice))) return false;
        if (maxPrice && (p.price == null || p.price > Number(maxPrice))) return false;

        // Min & Max Deposit / Rent
        if (minDeposit && (p.deposit == null || p.deposit < Number(minDeposit))) return false;
        if (maxDeposit && (p.deposit == null || p.deposit > Number(maxDeposit))) return false;
        if (minRent && (p.rent == null || p.rent < Number(minRent))) return false;
        if (maxRent && (p.rent == null || p.rent > Number(maxRent))) return false;

        // Min Rooms
        if (minRooms && ((p.bedrooms || (p as any).rooms || 0) < Number(minRooms))) return false;

        // Features filter
        if (selectedFeatures.length > 0) {
          const pFeat = p.features || [];
          const hasAll = selectedFeatures.every(f => pFeat.includes(f));
          if (!hasAll) return false;
        }

        // Year Built / Age
        if (minYearBuilt && (p.yearBuilt == null || p.yearBuilt < Number(minYearBuilt))) return false;
        if (maxYearBuilt && (p.yearBuilt == null || p.yearBuilt > Number(maxYearBuilt))) return false;

        // Floor
        if (minFloor && (p.floor == null || p.floor < Number(minFloor))) return false;
        if (maxFloor && (p.floor == null || p.floor > Number(maxFloor))) return false;

        // Parking Spaces
        if (minParking && ((p.parkingSpaces || 0) < Number(minParking))) return false;

        // Bathrooms
        if (minBathrooms && ((p.bathrooms || 0) < Number(minBathrooms))) return false;

        // Neighborhood / Area
        if (debouncedNeighborhoodFilter) {
          const nf = debouncedNeighborhoodFilter.toLowerCase().trim();
          const nVal = (p.neighborhood || (p as any).areaName || p.address || '').toLowerCase();
          if (!nVal.includes(nf)) return false;
        }

        // Document Type
        if (documentTypeFilter && ((p as any).documentType || '') !== documentTypeFilter) return false;

        // Owner filter (Name or Phone)
        if (debouncedOwnerFilter) {
          const ofLow = debouncedOwnerFilter.toLowerCase().trim();
          const oName = (p.ownerName || '').toLowerCase();
          const oPhone = (p.ownerPhone || '').toLowerCase();
          if (!oName.includes(ofLow) && !oPhone.includes(ofLow)) return false;
        }

        // Agent filter
        if (debouncedAgentFilter) {
          const ag = ((p as any).agentName || (p as any).agent || p.registeredByAgentName || '').toLowerCase();
          if (!ag.includes(debouncedAgentFilter.toLowerCase())) return false;
        }

        // Role-based Agent isolation (Requirement 5: هر مباشر به مجموعه ملک‌هایی که توسط خود ثبت نموده دسترسی دارد و مدیریت به همه)
        if (activeUser.role === 'agent' && activeUser.agentId) {
          if (p.registeredByAgentId && p.registeredByAgentId !== activeUser.agentId) {
            return false;
          }
        }

        if (!query) return true;
        const hay = [p.code, p.title, p.address, p.description, p.neighborhood, (p as any).documentType, p.ownerName, p.ownerPhone]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return hay.includes(query);
      })
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }, [
    properties, debouncedQ, filterType, filterTx, filterStatus,
    minArea, maxArea, minPrice, maxPrice, minDeposit, maxDeposit, minRent, maxRent,
    minRooms, selectedFeatures, debouncedAgentFilter,
    minYearBuilt, maxYearBuilt, minFloor, maxFloor, minParking, minBathrooms,
    debouncedNeighborhoodFilter, documentTypeFilter, debouncedOwnerFilter, activeUser
  ]);

  const openNew = () => setSearchParams({ mode: 'new' });
  const openEdit = (id: number) => setSearchParams({ id: String(id) });
  const closeForm = () => setSearchParams({});

  const handleDelete = async (p: Property) => {
    if (!p.id) return;
    if (!confirm(`آیا از حذف ملک «${p.title}» مطمئن هستید؟`)) return;
    await runWithLock(`delete-${p.id}`, async () => {
      try {
        await db.properties.delete(p.id!);
        toast.success('ملک حذف شد');
      } catch (e: any) {
        toast.error(e?.response?.data?.error || 'خطا در حذف ملک');
      }
    });
  };

  if (showForm) {
    return (
      <PropertyForm
        editId={editId ? Number(editId) : undefined}
        customers={customers}
        allProperties={properties as any}
        activeUser={activeUser}
        agentsList={agentsList}
        onViewExisting={(id) => {
          openEdit(id);
        }}
        onClose={closeForm}
        onSaved={async (id, sendToChannel) => {
          closeForm();
          const saved = await db.properties.get(id);
          if (saved) {
            // Requirement 6: امکان ارسال اتوماتیک ملک در گروه‌ها و کانال‌هایی که بات عضو است
            if (sendToChannel || settings?.autoBroadcastOnCreate) {
              setBroadcastModalProperty(saved);
            }
          }
        }}
      />
    );
  }

  return (
    <div className="space-y-5" dir="rtl">
      {/* زیرمجموعه ناوبری املاک و فایل‌ها */}
      <div className="flex items-center gap-2 bg-white p-2 rounded-2xl border border-slate-200/80 shadow-2xs overflow-x-auto">
        <Link
          to="/properties"
          className="px-4 py-2 rounded-xl text-xs font-bold bg-sky-700 text-white shadow-xs flex items-center gap-2 shrink-0"
        >
          <Building2 size={15} />
          <span>بانک و فهرست املاک و فایل‌ها</span>
        </Link>
        <Link
          to="/board"
          className="px-4 py-2 rounded-xl text-xs font-bold bg-amber-50 text-amber-900 hover:bg-amber-100 border border-amber-200 shadow-2xs flex items-center gap-2 transition-all shrink-0"
        >
          <LayoutGrid size={15} className="text-amber-600" />
          <span>تابلوی اعلانات املاک (واحد، زمین، تجاری، مغازه، کارخانه، کارگاه، انبار)</span>
          <span className="text-[10px] bg-amber-200 text-amber-900 px-2 py-0.5 rounded-full font-bold">منوی تابلو</span>
        </Link>
        <Link
          to="/smart-matching"
          className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-50 text-slate-700 hover:text-purple-700 hover:bg-purple-50 border border-slate-200 shadow-2xs flex items-center gap-2 transition-all shrink-0"
        >
          <Sparkles size={15} className="text-purple-600" />
          <span>تطبیق هوشمند املاک با متقاضیان</span>
          <span className="text-[10px] bg-purple-100 text-purple-800 px-2 py-0.5 rounded-full font-bold">هوش مصنوعی</span>
        </Link>
        <button
          type="button"
          onClick={() => setIsDeepSeekAssistantOpen(true)}
          className="px-4 py-2 rounded-xl text-xs font-bold bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-700 hover:from-blue-700 hover:to-indigo-800 text-white shadow-2xs flex items-center gap-2 transition-all shrink-0 cursor-pointer ring-1 ring-blue-400/30"
          title="دستیار هوش مصنوعی DeepSeek: نگارش متن آگهی ملک و تحلیل قیمت"
        >
          <Sparkles size={15} className="text-yellow-300" />
          <span>هوش مصنوعی DeepSeek</span>
          <span className="text-[10px] bg-white/20 text-white px-2 py-0.5 rounded-full font-bold">DeepSeek V3 / R1</span>
        </button>
      </div>

      {/* نوار وضعیت دسترسی نقش مباشر / مدیریت (Requirement 5) */}
      <div className={`p-3.5 rounded-2xl border flex flex-col sm:flex-row items-center justify-between gap-3 shadow-2xs ${
        activeUser.role === 'agent'
          ? 'bg-sky-50/80 border-sky-200 text-sky-950'
          : 'bg-emerald-50/80 border-emerald-200 text-emerald-950'
      }`}>
        <div className="flex items-center gap-3">
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold text-white shadow-xs shrink-0 ${
            activeUser.role === 'agent' ? 'bg-sky-600' : 'bg-emerald-600'
          }`}>
            {activeUser.role === 'agent' ? <UserCheck size={20} /> : '👑'}
          </div>
          <div>
            <div className="text-xs font-bold flex items-center gap-2">
              <span>سطح دسترسی فعال: </span>
              {activeUser.role === 'manager' ? (
                <strong className="text-emerald-700 font-black">مدیریت نرم‌افزار (دسترسی به تمامی ملک‌ها)</strong>
              ) : (
                <strong className="text-sky-700 font-black">مباشر: {activeUser.agentName} (فقط ملک‌های ثبت‌شده توسط خود)</strong>
              )}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              {activeUser.role === 'manager'
                ? 'شما به عنوان مدیر، به کلیه فایل‌های ثبت شده توسط همه مباشران و فایل‌های عمومی آژانس دسترسی دارید.'
                : `بر اساس الزامات امنیتی، فقط ملک‌هایی که توسط شما (${activeUser.agentName}) ثبت شده نمایش داده می‌شود.`}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsSwitchUserModalOpen(true)}
          className="px-3.5 py-2 rounded-xl bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 text-xs font-bold transition shadow-2xs shrink-0 cursor-pointer flex items-center gap-1.5"
        >
          <span>🔄 تغییر نقش / تعویض مباشر</span>
        </button>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-sky-100 text-sky-700 flex items-center justify-center shadow-xs">
            <Building2 size={24} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold text-slate-800">املاک و فایل‌ها</h1>
              <span className="text-[11px] bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full font-bold flex items-center gap-1 border border-emerald-200" title="امکان ثبت بی‌نهایت فایل ملکی در پایگاه داده محلی">
                <InfinityIcon size={13} className="text-emerald-600" />
                ظرفیت: بی‌نهایت (∞)
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              مجموع {properties.length} ملک ثبت شده (نمایش {filtered.length} مورد) · فروش، رهن کامل و اجاره
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => setIsExcelModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-sky-50 text-sky-700 hover:bg-sky-100 border border-sky-200 transition font-bold text-xs shadow-xs active:scale-95"
          >
            <FileSpreadsheet size={16} className="text-sky-600" />
            ورود از اکسل
          </button>

          <button
            onClick={handleExportToExcel}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-50 text-slate-700 hover:bg-slate-100 border border-slate-200 transition font-bold text-xs shadow-xs active:scale-95"
          >
            <Download size={16} className="text-slate-600" />
            خروجی اکسل
          </button>

          <button
            onClick={openNew}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 transition font-bold text-xs shadow-sm active:scale-95"
          >
            <Plus size={16} />
            ثبت ملک جدید
          </button>
        </div>
      </div>

      {/* نوار جستجوی پیشرفته املاک ثبت شده */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-slate-700 text-sm font-bold">
            <Filter size={17} className="text-emerald-600" />
            <span>جستجوی پیشرفته املاک ثبت‌شده</span>
          </div>
          <button
            type="button"
            onClick={() => setIsAdvancedOpen(!isAdvancedOpen)}
            className={`text-xs px-3 py-1.5 rounded-lg border font-bold flex items-center gap-1.5 transition-all ${
              isAdvancedOpen || minArea || maxArea || minPrice || maxPrice || minDeposit || maxDeposit || minRent || maxRent || minRooms || selectedFeatures.length > 0 || agentFilter
                ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Sparkles size={14} className="text-purple-500" />
            <span>{isAdvancedOpen ? 'بستن فیلترهای تکمیلی' : 'فیلترهای تکمیلی (قیمت، متراژ، امکانات)'}</span>
            {(minArea || maxArea || minPrice || maxPrice || minDeposit || maxDeposit || minRent || maxRent || minRooms || selectedFeatures.length > 0 || agentFilter) && (
              <span className="w-2 h-2 rounded-full bg-emerald-600"></span>
            )}
          </button>
        </div>

        {/* Basic Search Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              className="input pr-9"
              placeholder="جستجو در کد، عنوان، آدرس، محله، مالک..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <select className="input" value={filterType} onChange={(e) => setFilterType(e.target.value as PropertyType | '')}>
            <option value="">همه انواع ملک</option>
            {PROPERTY_TYPES.map((t) => (
              <option key={t.value} value={t.value}>{t.label}</option>
            ))}
          </select>
          <select className="input" value={filterTx} onChange={(e) => setFilterTx(e.target.value as TransactionType | '')}>
            <option value="">همه انواع معامله</option>
            {TRANSACTION_TYPES.map((t) => (
              <option key={t.value} value={t.value}>{t.label}</option>
            ))}
          </select>
          <select className="input" value={filterStatus} onChange={(e) => setFilterStatus(e.target.value as PropertyStatus | '')}>
            <option value="">همه وضعیت‌ها</option>
            {PROPERTY_STATUSES.map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </select>
        </div>

        {/* Collapsible Advanced Filters Drawer */}
        {isAdvancedOpen && (
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-4 animate-in slide-in-from-top-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">حداقل متراژ (متر):</label>
                <input
                  type="number"
                  placeholder="مثال: 80"
                  value={minArea}
                  onChange={(e) => setMinArea(e.target.value)}
                  className="input text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">حداکثر متراژ (متر):</label>
                <input
                  type="number"
                  placeholder="مثال: 150"
                  value={maxArea}
                  onChange={(e) => setMaxArea(e.target.value)}
                  className="input text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">حداقل تعداد خواب / اتاق:</label>
                <input
                  type="number"
                  placeholder="مثال: 2"
                  value={minRooms}
                  onChange={(e) => setMinRooms(e.target.value)}
                  className="input text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">مشاور / کارشناس فایل:</label>
                <input
                  type="text"
                  placeholder="نام مشاور..."
                  value={agentFilter}
                  onChange={(e) => setAgentFilter(e.target.value)}
                  className="input text-xs"
                />
              </div>
            </div>

            {/* Price & Rent Ranges */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">حداقل قیمت خرید (ریال/تومان):</label>
                <input
                  type="number"
                  placeholder="مثال: 1000000000"
                  value={minPrice}
                  onChange={(e) => setMinPrice(e.target.value)}
                  className="input text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">حداکثر قیمت خرید:</label>
                <input
                  type="number"
                  placeholder="مثال: 8000000000"
                  value={maxPrice}
                  onChange={(e) => setMaxPrice(e.target.value)}
                  className="input text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">حداکثر ودیعه / رهن:</label>
                <input
                  type="number"
                  placeholder="مثال: 500000000"
                  value={maxDeposit}
                  onChange={(e) => setMaxDeposit(e.target.value)}
                  className="input text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">حداکثر اجاره ماهانه:</label>
                <input
                  type="number"
                  placeholder="مثال: 20000000"
                  value={maxRent}
                  onChange={(e) => setMaxRent(e.target.value)}
                  className="input text-xs"
                />
              </div>
            </div>

            {/* Building Age, Floor & Parking */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">حداقل سال ساخت (شمسی):</label>
                <input
                  type="number"
                  placeholder="مثال: 1395"
                  value={minYearBuilt}
                  onChange={(e) => setMinYearBuilt(e.target.value)}
                  className="input text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">حداکثر سال ساخت (شمسی):</label>
                <input
                  type="number"
                  placeholder="مثال: 1403"
                  value={maxYearBuilt}
                  onChange={(e) => setMaxYearBuilt(e.target.value)}
                  className="input text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">طبقه واحد (از / تا):</label>
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    placeholder="از"
                    value={minFloor}
                    onChange={(e) => setMinFloor(e.target.value)}
                    className="input text-xs"
                  />
                  <span className="text-slate-400 text-xs">تا</span>
                  <input
                    type="number"
                    placeholder="تا"
                    value={maxFloor}
                    onChange={(e) => setMaxFloor(e.target.value)}
                    className="input text-xs"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">حداقل تعداد پارکینگ:</label>
                <input
                  type="number"
                  placeholder="مثال: 1"
                  value={minParking}
                  onChange={(e) => setMinParking(e.target.value)}
                  className="input text-xs"
                />
              </div>
            </div>

            {/* Neighborhood, Document Type & Owner */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">محدوده / محله ملک:</label>
                <input
                  type="text"
                  placeholder="مثال: نیاوران، سجاد، الهیه..."
                  value={neighborhoodFilter}
                  onChange={(e) => setNeighborhoodFilter(e.target.value)}
                  className="input text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">نوع سند ملکی:</label>
                <select
                  value={documentTypeFilter}
                  onChange={(e) => setDocumentTypeFilter(e.target.value)}
                  className="input text-xs"
                >
                  <option value="">همه انواع سند</option>
                  {documentTypeOptions.map((dt) => (
                    <option key={dt} value={dt}>{dt}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">مالک (نام یا تلفن):</label>
                <input
                  type="text"
                  placeholder="جستجو در مشخصات مالک..."
                  value={ownerFilter}
                  onChange={(e) => setOwnerFilter(e.target.value)}
                  className="input text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">حداقل تعداد سرویس بهداشتی:</label>
                <input
                  type="number"
                  placeholder="مثال: 2"
                  value={minBathrooms}
                  onChange={(e) => setMinBathrooms(e.target.value)}
                  className="input text-xs"
                />
              </div>
            </div>

            {/* Amenities / Features Multi-Select */}
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-2">فیلتر بر اساس امکانات ملک:</label>
              <div className="flex flex-wrap gap-1.5">
                {FEATURE_OPTIONS.map((feat) => {
                  const isChecked = selectedFeatures.includes(feat.value);
                  return (
                    <button
                      key={feat.value}
                      type="button"
                      onClick={() => {
                        setSelectedFeatures(prev =>
                          isChecked ? prev.filter(f => f !== feat.value) : [...prev, feat.value]
                        );
                      }}
                      className={`text-[11px] px-2.5 py-1 rounded-lg border font-medium transition-all ${
                        isChecked 
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs' 
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {isChecked ? `✓ ${feat.label}` : feat.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Clear All Filters Button */}
            <div className="flex justify-end pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => {
                  setQ('');
                  setFilterType('');
                  setFilterTx('');
                  setFilterStatus('');
                  setMinPrice('');
                  setMaxPrice('');
                  setMinDeposit('');
                  setMaxDeposit('');
                  setMinRent('');
                  setMaxRent('');
                  setMinArea('');
                  setMaxArea('');
                  setMinRooms('');
                  setMinYearBuilt('');
                  setMaxYearBuilt('');
                  setMinFloor('');
                  setMaxFloor('');
                  setMinParking('');
                  setMinBathrooms('');
                  setNeighborhoodFilter('');
                  setDocumentTypeFilter('');
                  setOwnerFilter('');
                  setSelectedFeatures([]);
                  setAgentFilter('');
                }}
                className="py-1.5 px-4 rounded-lg text-xs font-bold text-slate-600 bg-slate-200 hover:bg-slate-300 transition flex items-center gap-1.5"
              >
                <RotateCcw size={13} />
                <span>پاکسازی تمام فیلترها</span>
              </button>
            </div>
          </div>
        )}

        {/* Counter and Status */}
        <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
          <span>
            نمایش <strong className="text-emerald-700 font-bold">{filtered.length}</strong> ملک از مجموع{' '}
            <span className="font-bold text-slate-700">{properties.length}</span> ملک ثبت‌شده
          </span>
          {(q || filterType || filterTx || filterStatus || minArea || maxArea || minPrice || maxPrice || minDeposit || maxDeposit || minRent || maxRent || minRooms || minYearBuilt || maxYearBuilt || minFloor || maxFloor || minParking || minBathrooms || neighborhoodFilter || documentTypeFilter || ownerFilter || selectedFeatures.length > 0 || agentFilter) && (
            <span className="text-xs text-emerald-600 font-medium">فیلترهای پیشرفته جستجو فعال است</span>
          )}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white rounded-xl border border-dashed border-slate-300 p-12 text-center text-slate-500">
          <Building2 className="mx-auto mb-3 text-slate-300" size={40} />
          <p className="font-medium">ملکی یافت نشد</p>
          <p className="text-sm mt-1">با دکمه «ثبت ملک جدید» اولین ملک را اضافه کنید.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((p) => (
            <article
              key={p.id}
              className="bg-white rounded-xl border border-slate-200 shadow-sm hover:shadow-md transition overflow-hidden flex flex-col"
            >
              <div className="aspect-[16/10] bg-slate-100 relative overflow-hidden">
                {primaryThumbs[p.id!] ? (
                  <img src={primaryThumbs[p.id!]} alt={p.title} className="w-full h-full object-cover" loading="lazy" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-slate-300">
                    <Building2 size={40} />
                  </div>
                )}
              </div>
              <div className="p-4 flex-1 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs text-slate-400 font-mono">{p.code}</div>
                    <h3 className="font-bold text-slate-800 leading-snug mt-0.5">{p.title}</h3>
                  </div>
                  <StatusBadge status={p.status} />
                </div>
                <div className="flex flex-wrap gap-1.5 text-xs">
                  <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">{labelOf(PROPERTY_TYPES, p.propertyType)}</span>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700">{labelOf(TRANSACTION_TYPES, p.transactionType)}</span>
                  {p.area != null && <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700">{p.area} متر</span>}
                </div>
                <div className="text-sm text-slate-600 space-y-1">
                  {p.transactionType === 'sale' && p.price != null && (
                    <div>قیمت: <strong className="text-slate-800">{formatPrice(p.price)}</strong> ریال</div>
                  )}
                  {(p.transactionType === 'rent' || p.transactionType === 'rent_mortgage' || p.transactionType === 'mortgage') && (
                    <>
                      {p.deposit != null && <div>ودیعه: <strong className="text-slate-800">{formatPrice(p.deposit)}</strong></div>}
                      {p.rent != null && <div>اجاره: <strong className="text-slate-800">{formatPrice(p.rent)}</strong></div>}
                    </>
                  )}
                  {p.address && (
                    <div className="flex items-start gap-1 text-slate-500 text-xs mt-1">
                      <MapPin size={12} className="mt-0.5 shrink-0" />
                      <span className="line-clamp-2">{p.address}</span>
                    </div>
                  )}
                </div>
              </div>
              <div className="px-4 py-3 border-t border-slate-100 flex flex-wrap items-center gap-1.5 bg-slate-50/50">
                {/* Requirement 7: دکمه انتشار در اینستاگرام (پست، استوری، ریلز) */}
                <button
                  type="button"
                  onClick={() => setInstagramModalProperty(p)}
                  className="inline-flex items-center justify-center gap-1 py-1.5 px-2.5 rounded-lg text-xs font-bold text-white bg-gradient-to-r from-rose-600 to-purple-600 hover:from-rose-700 hover:to-purple-700 shadow-2xs transition cursor-pointer"
                  title="تولید محتوا و ارسال به اینستاگرام (پست ۱:۱، بنر استوری ۹:۱۶ و سناریوی ریلز)"
                >
                  <span>📸 اینستاگرام</span>
                </button>

                {/* Requirement 6: دکمه ارسال به کانال‌ها و گروه‌های بات با تصویر، مشخصات کامل، متن AI بدون اطلاعات مالک */}
                <button
                  type="button"
                  onClick={() => setBroadcastModalProperty(p)}
                  className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg text-xs font-bold text-white bg-sky-600 hover:bg-sky-700 shadow-2xs transition cursor-pointer"
                  title="ارسال اتوماتیک این ملک به کانال‌ها و گروه‌های بات (تلگرام، بله، روبیکا) با تصویر و متن هوش مصنوعی بدون اطلاعات مالک"
                >
                  <Send size={13} />
                  <span>کانال‌ها و گروه‌ها</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShareModalProperty(p)}
                  className="inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg text-xs font-bold text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 shadow-2xs transition cursor-pointer"
                  title="ارسال مشخصات این ملک به مشتریان از طریق ربات‌های بله، تلگرام، روبیکا یا پیامک"
                >
                  <Bot size={13} className="text-purple-600" />
                  <span>به مشتری</span>
                </button>

                {/* Requirement 6: تنظیمات سطح نمایش برای دیگران و اشتراک در تابلو */}
                <button
                  type="button"
                  onClick={() => setVisibilityModalProperty(p)}
                  className="inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg text-xs font-bold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 transition cursor-pointer"
                  title="تنظیمات سطح نمایش اطلاعات برای دیگران و اشتراک‌گذاری در تابلو"
                >
                  <ShieldCheck size={13} className="text-amber-600" />
                  <span>سطح نمایش</span>
                </button>

                <button onClick={() => openEdit(p.id!)} className="inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 transition cursor-pointer">
                  <Pencil size={13} /> ویرایش
                </button>
                <button
                  onClick={() => handleDelete(p)}
                  disabled={Boolean(p.id && isLocked(`delete-${p.id}`))}
                  className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-xs text-rose-600 hover:bg-rose-50 disabled:opacity-50 transition cursor-pointer"
                  title="حذف"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Modal for sending property to customers via Bots */}
      <SendPropertyToCustomerModal
        isOpen={Boolean(shareModalProperty)}
        onClose={() => setShareModalProperty(null)}
        property={shareModalProperty}
      />

      {/* Modal for sending property to channels and groups where bots are members (Legacy/Specific) */}
      <SendPropertyToChannelModal
        isOpen={Boolean(channelModalProperty)}
        onClose={() => setChannelModalProperty(null)}
        property={channelModalProperty}
        settings={settings}
      />

      {/* Requirement 6: Modal for automated property broadcast to channels and groups with image, AI text & full specs */}
      <AutoPropertyBroadcastModal
        isOpen={Boolean(broadcastModalProperty)}
        onClose={() => setBroadcastModalProperty(null)}
        property={broadcastModalProperty}
        onOpenInstagramModal={(prop) => setInstagramModalProperty(prop)}
      />

      {/* Requirement 7: Modal for publishing property to Instagram as Post, Story, or Reels */}
      <InstagramPropertyPublisherModal
        isOpen={Boolean(instagramModalProperty)}
        onClose={() => setInstagramModalProperty(null)}
        property={instagramModalProperty}
      />

      {/* Modal for importing properties from Excel */}
      <ExcelPropertyImportModal
        isOpen={isExcelModalOpen}
        onClose={() => setIsExcelModalOpen(false)}
      />

      {/* Requirement 6: Modal for configuring public visibility settings */}
      <PropertyVisibilitySettingsModal
        isOpen={Boolean(visibilityModalProperty)}
        onClose={() => setVisibilityModalProperty(null)}
        property={visibilityModalProperty}
      />

      {/* Switch Active User / Role Modal (Requirement 5) */}
      {isSwitchUserModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in" dir="rtl">
          <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full border border-slate-200 overflow-hidden flex flex-col">
            <div className="bg-gradient-to-r from-slate-900 to-sky-950 p-4 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <UserCheck size={20} className="text-amber-400" />
                <h3 className="font-bold text-sm">انتخاب نقش و کاربر فعال سیستم</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsSwitchUserModalOpen(false)}
                className="p-1 rounded-lg text-white/80 hover:text-white hover:bg-white/10"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-4 space-y-3 text-xs">
              <p className="text-slate-500">
                بر اساس نیازمندی سیستم: هر مباشر فقط به املاک ثبت‌شده توسط خود دسترسی دارد و مدیریت قابلیت مشاهده تمامی ملک‌ها را داراست.
              </p>

              {/* Manager Option */}
              <div
                onClick={() => {
                  const state: ActiveUserState = { role: 'manager', agentName: 'مدیریت سامانه' };
                  setActiveUser(state);
                  setActiveUserState(state);
                  setIsSwitchUserModalOpen(false);
                  toast.success('دسترسی به مدیریت کل تغییر یافت (مشاهده تمامی املاک)');
                }}
                className={`p-3.5 rounded-2xl border-2 transition cursor-pointer flex items-center justify-between ${
                  activeUser.role === 'manager'
                    ? 'bg-emerald-50/70 border-emerald-500 shadow-xs'
                    : 'bg-white border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-bold shadow-xs">
                    👑
                  </div>
                  <div>
                    <div className="font-black text-slate-800 text-sm">مدیریت سامانه نرم‌افزار</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      دسترسی کامل و مشاهده تمام ملک‌ها و فایل‌های آژانس
                    </div>
                  </div>
                </div>
                {activeUser.role === 'manager' && (
                  <Check size={18} className="text-emerald-600 font-bold" />
                )}
              </div>

              <div className="text-[11px] font-bold text-slate-400 pt-1">
                یا انتخاب مباشر جهت بررسی دسترسی اختصاصی به ملک‌های خود:
              </div>

              {/* Agents List */}
              <div className="space-y-2 max-h-56 overflow-y-auto">
                {agentsList.map((agent) => {
                  const isCur = activeUser.role === 'agent' && activeUser.agentId === agent.id;
                  return (
                    <div
                      key={agent.id}
                      onClick={() => {
                        const state: ActiveUserState = {
                          role: 'agent',
                          agentId: agent.id,
                          agentName: agent.fullName,
                          agentPhone: agent.phone,
                        };
                        setActiveUser(state);
                        setActiveUserState(state);
                        setIsSwitchUserModalOpen(false);
                        toast.success(`دسترسی به مباشر: «${agent.fullName}» تغییر یافت (فقط املاک ثبت‌شده خود)`);
                      }}
                      className={`p-3 rounded-xl border transition cursor-pointer flex items-center justify-between ${
                        isCur
                          ? 'bg-sky-50 border-sky-500 shadow-xs'
                          : 'bg-white border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-sky-100 text-sky-800 flex items-center justify-center font-bold text-xs">
                          <UserCheck size={15} />
                        </div>
                        <div>
                          <div className="font-bold text-slate-800">{agent.fullName}</div>
                          <div className="text-[10px] text-slate-500">
                            مباشر املاک · تلفن: {agent.phone}
                          </div>
                        </div>
                      </div>
                      {isCur && <Check size={16} className="text-sky-600 font-bold" />}
                    </div>
                  );
                })}
              </div>

            </div>

            <div className="p-3 bg-slate-50 border-t border-slate-200 text-left">
              <button
                type="button"
                onClick={() => setIsSwitchUserModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-slate-600 font-bold text-xs hover:bg-slate-100"
              >
                انصراف
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DeepSeek AI Real Estate Assistant Modal */}
      <DeepSeekAiAssistantModal
        isOpen={isDeepSeekAssistantOpen}
        onClose={() => setIsDeepSeekAssistantOpen(false)}
      />

      <style>{`
        .input { width: 100%; padding: 0.55rem 0.75rem; border: 1px solid #e2e8f0; border-radius: 0.5rem; background: white; font-size: 0.9rem; outline: none; }
        .input:focus { border-color: #10b981; box-shadow: 0 0 0 3px rgba(16, 185, 129, 0.12); }
        .line-clamp-2 { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
      `}</style>
    </div>
  );
}

function StatusBadge({ status }: { status?: PropertyStatus }) {
  const map: Record<PropertyStatus, string> = {
    available: 'bg-emerald-100 text-emerald-700',
    reserved: 'bg-amber-100 text-amber-700',
    sold: 'bg-slate-200 text-slate-700',
    rented: 'bg-blue-100 text-blue-700',
    archived: 'bg-slate-100 text-slate-500',
  };
  const cls = status ? map[status] : 'bg-slate-100 text-slate-500';
  return (
    <span className={`text-[11px] font-medium px-2 py-0.5 rounded-full whitespace-nowrap ${cls}`}>
      {labelOf(PROPERTY_STATUSES, status)}
    </span>
  );
}

function PropertyForm({
  editId,
  customers,
  allProperties,
  activeUser,
  agentsList,
  onViewExisting,
  onClose,
  onSaved,
}: {
  editId?: number;
  customers: Customer[];
  allProperties: Property[];
  activeUser: ActiveUserState;
  agentsList: AgentProfile[];
  onViewExisting: (id: number) => void;
  onClose: () => void;
  onSaved: (id: number, sendToChannel?: boolean) => void;
}) {
  const [form, setForm] = useState<Property>({ ...emptyForm, code: generatePropertyCode() });
  const { isLocked, runWithLock } = useSubmitLock();
  const staticRef = useStaticReferenceData();
  const documentTypeOptions = staticRef.documentTypes.length > 0 ? staticRef.documentTypes : DOCUMENT_TYPES;
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(!!editId);
  const [sendToChannelAfterSave, setSendToChannelAfterSave] = useState(false);

  // Duplicate Property Alert Modal state (Requirement: جلوگیری از ثبت ملک تکراری)
  const [duplicateAlert, setDuplicateAlert] = useState<{
    isOpen: boolean;
    matchedProperty: Property | null;
    reasons: string[];
    pendingPayload?: Property;
  } | null>(null);

  useEffect(() => {
    if (!editId) {
      // Auto-assign active agent if registering new property
      if (activeUser.role === 'agent' && activeUser.agentId) {
        setForm((prev) => ({
          ...prev,
          registeredByAgentId: activeUser.agentId,
          registeredByAgentName: activeUser.agentName,
          registeredByAgentPhone: activeUser.agentPhone,
        }));
      } else if (activeUser.role === 'manager') {
        setForm((prev) => ({
          ...prev,
          registeredByAgentId: 'manager',
          registeredByAgentName: 'مدیریت سامانه',
          registeredByAgentPhone: '',
        }));
      }
      return;
    }

    setLoading(true);
    db.properties.get(editId)
      .then((p) => {
        if (p) setForm(p);
        else toast.error('ملک یافت نشد');
      })
      .catch(() => toast.error('خطا در بارگذاری ملک'))
      .finally(() => setLoading(false));
  }, [editId, activeUser]);

  const update = <K extends keyof Property>(key: K, value: Property[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const toggleFeature = (feature: PropertyFeature) => {
    const current = (form.features || []) as PropertyFeature[];
    const next = current.includes(feature)
      ? current.filter((f) => f !== feature)
      : [...current, feature];
    update('features', next);
  };

  const savePayload = async (payload: Property, bypassDuplicateCheck = false) => {
    await runWithLock('save-property', async () => {
      setSaving(true);
      try {
        if (!bypassDuplicateCheck) {
          // Requirement: جلوگیری از ثبت ملک تکراری بر اساس شناسه ملک، موقعیت مکانی، تلفن مالک و تلفن ساکن
          const dupCheck = checkDuplicateProperty(payload, allProperties, form.id);
          if (dupCheck.isDuplicate && dupCheck.matchedProperty) {
            setSaving(false);
            setDuplicateAlert({
              isOpen: true,
              matchedProperty: dupCheck.matchedProperty,
              reasons: dupCheck.reasons,
              pendingPayload: payload,
            });
            return;
          }
        }

        let savedId: number;
        if (form.id) {
          await db.properties.put(payload);
          savedId = form.id;
          toast.success('ملک با موفقیت ویرایش شد');
        } else {
          savedId = await db.properties.add(payload);
          toast.success('ملک با موفقیت ثبت شد');
        }

        try {
          const { data } = await axios.post(`/api/matching/auto-match/${savedId}`, {
            minScore: 50,
            markMatchedScore: 70,
          });
          if (data?.count > 0) {
            toast.success(
              `${data.count} درخواست مشابه پیدا شد${data.markedMatched ? ` · ${data.markedMatched} مورد مچ‌شده` : ''}`,
              { duration: 5000 },
            );
          }
        } catch {
          /* مچ اختیاری */
        }

        onSaved(savedId, sendToChannelAfterSave);
      } catch (err: any) {
        console.error(err);
        toast.error(err?.response?.data?.error || err?.response?.data?.message || 'خطا در ذخیره‌سازی ملک');
      } finally {
        setSaving(false);
      }
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLocked('save-property')) return;
    if (!form.code.trim()) return toast.error('کد ملک الزامی است');
    if (!form.title.trim()) return toast.error('عنوان ملک الزامی است');

    const normalized = normalizePropertyPayload(form);
    const payload: Property = compactPayload({
      ...form,
      ...normalized,
      code: form.code.trim(),
      title: form.title.trim(),
      updatedAt: Date.now(),
      createdAt: form.createdAt || Date.now(),
      listedAt: form.listedAt || Date.now(),
      isSharedOnBoard: form.isSharedOnBoard !== false,
      boardSharedAt: form.isSharedOnBoard !== false ? (form.boardSharedAt || Date.now()) : undefined,
    }) as Property;

    await savePayload(payload, false);
  };

  if (loading) {
    return <div className="flex items-center justify-center h-64 text-slate-500">در حال بارگذاری...</div>;
  }

  const isEdit = Boolean(form.id);

  return (
    <div className="space-y-6" dir="rtl">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
            <Building2 size={22} />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-800">{isEdit ? 'ویرایش ملک' : 'ثبت ملک جدید'}</h1>
            <p className="text-sm text-slate-500">{isEdit ? `کد: ${form.code}` : 'اطلاعات ملک را وارد کنید'}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <label className="flex items-center gap-1.5 text-xs text-slate-700 bg-sky-50 border border-sky-200 px-3 py-2 rounded-lg cursor-pointer hover:bg-sky-100 transition">
            <input
              type="checkbox"
              checked={sendToChannelAfterSave}
              onChange={(e) => setSendToChannelAfterSave(e.target.checked)}
              className="rounded text-sky-600 focus:ring-sky-500 cursor-pointer"
            />
            <span className="font-bold flex items-center gap-1">
              <Send size={13} className="text-sky-600" />
              ارسال به کانال / گروه بات پس از ذخیره
            </span>
          </label>
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 transition flex items-center gap-2 text-xs font-bold">
            <X size={16} /> بازگشت به لیست
          </button>
          <button type="submit" form="property-form" disabled={saving || isLocked('save-property')} className="px-5 py-2 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 transition flex items-center gap-2 text-xs font-bold disabled:opacity-60 disabled:cursor-not-allowed">
            <Save size={16} />
            {saving || isLocked('save-property') ? 'در حال ذخیره...' : isEdit ? 'ذخیره تغییرات' : 'ثبت ملک'}
          </button>
        </div>
      </div>

      <form id="property-form" onSubmit={handleSubmit} className="space-y-6">
        <Section title="اطلاعات اصلی و شناسه ملک" icon={<Home size={18} />}>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <Field label="شناسه و کد ملک" required>
              <div className="flex items-center gap-1.5">
                <div className="relative flex-1">
                  <Hash size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input className="input pr-9 font-mono font-bold" value={form.code} onChange={(e) => update('code', e.target.value)} required />
                </div>
                {!isEdit && (
                  <button
                    type="button"
                    onClick={() => update('code', generatePropertyCode())}
                    className="px-2.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition shrink-0"
                    title="تولید شناسه جدید تصادفی"
                  >
                    <RotateCcw size={14} />
                  </button>
                )}
              </div>
            </Field>
            <Field label="عنوان ملک" required className="md:col-span-2">
              <input className="input" value={form.title} onChange={(e) => update('title', e.target.value)} placeholder="مثلاً: آپارتمان ۱۲۰ متری نیاوران" required />
            </Field>
            <Field label="نوع ملک">
              <select className="input" value={form.propertyType} onChange={(e) => update('propertyType', e.target.value as PropertyType)}>
                {PROPERTY_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
            </Field>
            <Field label="نوع معامله">
              <select className="input" value={form.transactionType} onChange={(e) => update('transactionType', e.target.value as TransactionType)}>
                {TRANSACTION_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
              </select>
            </Field>
            <Field label="وضعیت">
              <select className="input" value={form.status} onChange={(e) => update('status', e.target.value as PropertyStatus)}>
                {PROPERTY_STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select>
            </Field>
          </div>
        </Section>

        <Section title="قیمت‌ها" icon={<Banknote size={18} />}>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Field label="قیمت فروش (ریال)">
              <input type="number" className="input" value={form.price ?? ''} onChange={(e) => update('price', e.target.value ? Number(e.target.value) : undefined)} min={0} />
            </Field>
            <Field label="ودیعه / رهن (ریال)">
              <input type="number" className="input" value={form.deposit ?? ''} onChange={(e) => update('deposit', e.target.value ? Number(e.target.value) : undefined)} min={0} />
            </Field>
            <Field label="اجاره ماهانه (ریال)">
              <input type="number" className="input" value={form.rent ?? ''} onChange={(e) => update('rent', e.target.value ? Number(e.target.value) : undefined)} min={0} />
            </Field>
          </div>
        </Section>

        <Section title="مشخصات فیزیکی" icon={<Ruler size={18} />}>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            <Field label="متراژ (متر)">
              <input type="number" className="input" value={form.area ?? ''} onChange={(e) => update('area', e.target.value ? Number(e.target.value) : undefined)} min={0} step="0.1" />
            </Field>
            <Field label="تعداد اتاق">
              <input type="number" className="input" value={form.bedrooms ?? ''} onChange={(e) => update('bedrooms', e.target.value ? Number(e.target.value) : undefined)} min={0} />
            </Field>
            <Field label="تعداد سرویس">
              <input type="number" className="input" value={form.bathrooms ?? ''} onChange={(e) => update('bathrooms', e.target.value ? Number(e.target.value) : undefined)} min={0} />
            </Field>
            <Field label="طبقه">
              <input type="number" className="input" value={form.floor ?? ''} onChange={(e) => update('floor', e.target.value ? Number(e.target.value) : undefined)} />
            </Field>
            <Field label="کل طبقات">
              <input type="number" className="input" value={form.totalFloors ?? ''} onChange={(e) => update('totalFloors', e.target.value ? Number(e.target.value) : undefined)} min={0} />
            </Field>
            <Field label="سال ساخت">
              <input type="number" className="input" value={form.yearBuilt ?? ''} onChange={(e) => update('yearBuilt', e.target.value ? Number(e.target.value) : undefined)} min={1300} max={1500} />
            </Field>
            <Field label="تعداد پارکینگ">
              <div className="relative">
                <Car size={16} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input type="number" className="input pr-9" value={form.parkingSpaces ?? 0} onChange={(e) => update('parkingSpaces', Number(e.target.value) || 0)} min={0} />
              </div>
            </Field>
            <Field label="نوع سند ملکی">
              <select className="input" value={form.documentType || ''} onChange={(e) => update('documentType', e.target.value)}>
                <option value="">— انتخاب نوع سند —</option>
                {documentTypeOptions.map((dt) => (
                  <option key={dt} value={dt}>{dt}</option>
                ))}
              </select>
            </Field>
          </div>
        </Section>

        {/* موقعیت مکانی و مختصات جغرافیایی (Requirement: ثبت موقعیت مکانی و استفاده برای جلوگیری از ثبت تکراری) */}
        <Section title="موقعیت مکانی و مختصات جغرافیایی" icon={<MapPin size={18} />}>
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Field label="محله / محدوده / منطقه">
                <input
                  type="text"
                  className="input"
                  value={form.neighborhood || ''}
                  onChange={(e) => update('neighborhood', e.target.value)}
                  placeholder="مثال: نیاوران، سجاد، الهیه، گلسار..."
                />
              </Field>
              <Field label="آدرس کامل">
                <input
                  type="text"
                  className="input"
                  value={form.address || ''}
                  onChange={(e) => update('address', e.target.value)}
                  placeholder="خیابان، کوچه، پلاک، واحد..."
                />
              </Field>
            </div>

            {/* Interactive Location and GPS Picker */}
            <PropertyLocationPicker
              latitude={form.latitude}
              longitude={form.longitude}
              locationArea={form.locationArea}
              postalCode={form.postalCode}
              onChange={(loc) => {
                setForm((prev) => ({
                  ...prev,
                  latitude: loc.latitude,
                  longitude: loc.longitude,
                  locationArea: loc.locationArea,
                  postalCode: loc.postalCode,
                }));
              }}
            />
          </div>
        </Section>

        <Section 
          title="امکانات و ویژگی‌های ملک" 
          icon={<CheckSquare size={18} />}
          action={
            <VoiceSpeechToTextButton
              mode="features"
              buttonLabel="دیکته صوتی امکانات (مثلاً: پارکینگ، آسانسور...)"
              onTranscript={() => {}}
              onFeaturesRecognized={(feats) => {
                setForm((prev) => ({
                  ...prev,
                  features: Array.from(new Set([...(prev.features || []), ...feats]))
                }));
              }}
            />
          }
        >
          <div className="flex flex-wrap gap-2">
            {FEATURE_OPTIONS.map((f) => {
              const active = ((form.features || []) as string[]).includes(f.value);
              return (
                <button
                  key={f.value}
                  type="button"
                  onClick={() => toggleFeature(f.value)}
                  className={`px-3 py-1.5 rounded-full text-sm border transition ${
                    active
                      ? 'bg-emerald-50 border-emerald-500 text-emerald-700 font-medium'
                      : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>
        </Section>

        {form.id ? (
          <Section title="عکس و فیلم واحد" icon={<ImagePlus size={18} />}>
            <PropertyMediaGallery propertyId={form.id} />
          </Section>
        ) : (
          <div className="bg-amber-50 border border-amber-200 text-amber-800 text-sm rounded-xl px-4 py-3">
            پس از ثبت اولیه ملک، می‌توانید عکس و فیلم واحد را بارگذاری کنید.
          </div>
        )}

        {/* مالک، ساکن و اطلاعات مباشر ثبت‌کننده (Requirement: تلفن مالک و ساکن برای جلوگیری از ثبت تکراری و ثبت مباشر) */}
        <Section title="اطلاعات مالک، شخص ساکن و مباشر ثبت‌کننده" icon={<FileText size={18} />}>
          <div className="space-y-4">
            
            {/* مالک */}
            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3">
              <div className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                <Users size={15} className="text-indigo-600" />
                <span>مشخصات مالک (جهت ارتباط و جلوگیری از ثبت تکراری):</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <Field label="انتخاب از مشتریان">
                  <select
                    className="input text-xs"
                    value={form.ownerId ?? ''}
                    onChange={(e) => {
                      const val = e.target.value ? Number(e.target.value) : undefined;
                      const c = customers.find((item) => item.id === val);
                      setForm((prev) => ({
                        ...prev,
                        ownerId: val,
                        ownerName: c ? c.fullName : prev.ownerName,
                        ownerPhone: c ? (c.phone || '') : prev.ownerPhone,
                      }));
                    }}
                  >
                    <option value="">— مشتری را انتخاب کنید —</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>{c.fullName}{c.phone ? ` (${c.phone})` : ''}</option>
                    ))}
                  </select>
                </Field>
                <Field label="نام و نام خانوادگی مالک">
                  <input
                    type="text"
                    className="input text-xs"
                    value={form.ownerName || ''}
                    onChange={(e) => update('ownerName', e.target.value)}
                    placeholder="نام مالک..."
                  />
                </Field>
                <Field label="شماره تلفن تماس مالک (پارامتر منع تکرار)">
                  <input
                    type="text"
                    className="input font-mono text-xs"
                    dir="ltr"
                    value={form.ownerPhone || ''}
                    onChange={(e) => update('ownerPhone', e.target.value)}
                    placeholder="0912..."
                  />
                </Field>
              </div>
            </div>

            {/* شخص ساکن */}
            <div className="bg-purple-50/60 p-4 rounded-xl border border-purple-200 space-y-3">
              <div className="text-xs font-bold text-purple-900 flex items-center gap-1.5">
                <UserCheck size={15} className="text-purple-700" />
                <span>مشخصات شخص ساکن / مستأجر فعلی (پارامتر کلیدی منع ثبت تکراری):</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="نام شخص ساکن">
                  <input
                    type="text"
                    className="input text-xs"
                    value={form.residentName || ''}
                    onChange={(e) => update('residentName', e.target.value)}
                    placeholder="نام ساکن یا مستأجر فعلی..."
                  />
                </Field>
                <Field label="شماره تماس ساکن">
                  <input
                    type="text"
                    className="input font-mono text-xs"
                    dir="ltr"
                    value={form.residentPhone || ''}
                    onChange={(e) => update('residentPhone', e.target.value)}
                    placeholder="09..."
                  />
                </Field>
              </div>
            </div>

            {/* مباشر و مشاور ثبت‌کننده (Requirement 5) */}
            <div className="bg-emerald-50/60 p-4 rounded-xl border border-emerald-200 space-y-3">
              <div className="text-xs font-bold text-emerald-900 flex items-center gap-1.5">
                <UserCheck size={15} className="text-emerald-700" />
                <span>مباشر و مشاور ثبت‌کننده این ملک در سامانه:</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <Field label="انتخاب مباشر ثبت‌کننده">
                  <select
                    className="input text-xs"
                    value={form.registeredByAgentId || ''}
                    onChange={(e) => {
                      const aId = e.target.value;
                      if (aId === 'manager') {
                        setForm((prev) => ({
                          ...prev,
                          registeredByAgentId: 'manager',
                          registeredByAgentName: 'مدیریت سامانه',
                          registeredByAgentPhone: '',
                        }));
                      } else {
                        const ag = agentsList.find((a) => a.id === aId);
                        if (ag) {
                          setForm((prev) => ({
                            ...prev,
                            registeredByAgentId: ag.id,
                            registeredByAgentName: ag.fullName,
                            registeredByAgentPhone: ag.phone,
                          }));
                        }
                      }
                    }}
                  >
                    <option value="manager">👑 مدیریت سامانه نرم‌افزار</option>
                    {agentsList.map((a) => (
                      <option key={a.id} value={a.id}>👤 {a.fullName} ({a.phone})</option>
                    ))}
                  </select>
                </Field>

                <Field label="نام ثبت‌شده مباشر">
                  <input
                    type="text"
                    className="input text-xs bg-slate-50"
                    value={form.registeredByAgentName || ''}
                    onChange={(e) => update('registeredByAgentName', e.target.value)}
                  />
                </Field>

                <Field label="تلفن تماس مستقیم مباشر">
                  <input
                    type="text"
                    className="input font-mono text-xs bg-slate-50"
                    dir="ltr"
                    value={form.registeredByAgentPhone || ''}
                    onChange={(e) => update('registeredByAgentPhone', e.target.value)}
                  />
                </Field>
              </div>
            </div>

            {/* توضیحات */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <div className="flex items-center justify-between mb-1.5 flex-wrap gap-1">
                  <label className="text-xs font-medium text-slate-700">توضیحات عمومی ملک</label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isLocked('ai-ad')}
                      onClick={async () => {
                        await runWithLock('ai-ad', async () => {
                          const toastId = toast.loading('در حال نگارش متن آگهی با هوش مصنوعی DeepSeek...');
                          try {
                            const res = await axios.post('/api/ai/generate-property-ad', compactPayload({
                              title: form.title || 'ملک ویژه',
                              propertyType: form.propertyType,
                              dealType: form.transactionType === 'sale' ? 'sale' : 'rent',
                              area: form.area || 100,
                              rooms: form.bedrooms || 2,
                              floor: form.floor || 1,
                              neighborhood: form.neighborhood || form.address || 'منطقه',
                              price: form.price,
                              deposit: form.deposit,
                              monthlyRent: form.rent,
                              features: form.features || [],
                              tone: 'luxury'
                            }));
                            if (res.data?.success && res.data.description) {
                              setForm((prev) => ({ ...prev, description: res.data.description }));
                              toast.success(`متن آگهی با موفقیت توسط هوش مصنوعی (${res.data.source || 'DeepSeek'}) تولید شد ✨`, { id: toastId });
                            } else {
                              toast.error('خطا در تولید متن آگهی', { id: toastId });
                            }
                          } catch (err: any) {
                            toast.error(`خطا: ${err.message}`, { id: toastId });
                          }
                        });
                      }}
                      className="px-2.5 py-1 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-lg text-[11px] font-bold flex items-center gap-1 shadow-2xs transition-all cursor-pointer ring-1 ring-blue-400/30"
                      title="نگارش خودکار متن تبلیغاتی آگهی برای دیوار و پیام‌رسان‌ها با هوش مصنوعی DeepSeek"
                    >
                      <Sparkles size={12} className="text-yellow-300" />
                      <span>{isLocked('ai-ad') ? 'در حال نگارش...' : 'نگارش آگهی با DeepSeek'}</span>
                    </button>

                    <VoiceSpeechToTextButton
                      mode="text"
                      buttonLabel="🎙️ دیکته صوتی توضیحات"
                      onTranscript={(spokenText) => {
                        setForm((prev) => ({
                          ...prev,
                          description: prev.description ? `${prev.description} ${spokenText}` : spokenText
                        }));
                      }}
                    />
                  </div>
                </div>
                <textarea 
                  className="input min-h-[90px] text-xs leading-relaxed" 
                  value={form.description || ''} 
                  onChange={(e) => update('description', e.target.value)} 
                  placeholder="توضیحات ملک را بنویسید یا با دکمه نگارش DeepSeek و دیکته صوتی ایجاد نمایید..."
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-slate-700">یادداشت داخلی (فقط برای مشاور و غیرقابل نمایش در تابلو)</label>
                  <VoiceSpeechToTextButton
                    mode="text"
                    buttonLabel="🎙️ دیکته صوتی یادداشت"
                    onTranscript={(spokenText) => {
                      setForm((prev) => ({
                        ...prev,
                        notes: prev.notes ? `${prev.notes} ${spokenText}` : spokenText
                      }));
                    }}
                  />
                </div>
                <textarea 
                  className="input min-h-[90px] text-xs leading-relaxed" 
                  value={form.notes || ''} 
                  onChange={(e) => update('notes', e.target.value)} 
                  placeholder="یادداشت‌های محرمانه مشاور، هماهنگی‌های بازدید و..."
                />
              </div>
            </div>

          </div>
        </Section>

        {/* تنظیمات اشتراک‌گذاری در تابلو و سطح نمایش اطلاعات برای دیگران (Requirements 6 & 7) */}
        <Section title="اشتراک‌گذاری در تابلو و تنظیم سطح نمایش اطلاعات" icon={<Share2 size={18} />}>
          <div className="space-y-4">
            
            {/* Toggle isSharedOnBoard */}
            <div className="bg-amber-50 border border-amber-200 p-4 rounded-2xl flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-200 text-amber-900 flex items-center justify-center font-bold">
                  <LayoutGrid size={20} />
                </div>
                <div>
                  <div className="font-bold text-xs text-slate-800">
                    اشتراک‌گذاری در تابلوی اعلانات املاک (منوی تابلو)
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    امکان مشاهده و جستجوی این فایل توسط سایر مباشران، همکاران و متقاضیان در منوی تابلو
                  </div>
                </div>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.isSharedOnBoard !== false}
                  onChange={(e) => update('isSharedOnBoard', e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-600"></div>
              </label>
            </div>

            {/* Visibility checkboxes */}
            <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-2">
              <div className="text-xs font-bold text-slate-700 mb-2 flex items-center gap-1.5">
                <ShieldCheck size={16} className="text-sky-600" />
                <span>مشخص کنید چه اطلاعاتی از این ملک برای دیگران در تابلو نمایش داده شود:</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 text-xs">
                <label className="flex items-center gap-2 p-2 bg-white rounded-xl border border-slate-200 cursor-pointer hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={form.publicVisibilitySettings?.showPrice !== false}
                    onChange={(e) =>
                      update('publicVisibilitySettings', {
                        ...form.publicVisibilitySettings,
                        showPrice: e.target.checked,
                      })
                    }
                    className="rounded text-sky-600"
                  />
                  <span>نمایش قیمت و ارقام مالی دقیق</span>
                </label>

                <label className="flex items-center gap-2 p-2 bg-white rounded-xl border border-slate-200 cursor-pointer hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={Boolean(form.publicVisibilitySettings?.showExactAddress)}
                    onChange={(e) =>
                      update('publicVisibilitySettings', {
                        ...form.publicVisibilitySettings,
                        showExactAddress: e.target.checked,
                      })
                    }
                    className="rounded text-sky-600"
                  />
                  <span>نمایش آدرس کامل (کوچه و پلاک)</span>
                </label>

                <label className="flex items-center gap-2 p-2 bg-white rounded-xl border border-slate-200 cursor-pointer hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={form.publicVisibilitySettings?.showMapLocation !== false}
                    onChange={(e) =>
                      update('publicVisibilitySettings', {
                        ...form.publicVisibilitySettings,
                        showMapLocation: e.target.checked,
                      })
                    }
                    className="rounded text-sky-600"
                  />
                  <span>نمایش موقعیت روی نقشه</span>
                </label>

                <label className="flex items-center gap-2 p-2 bg-white rounded-xl border border-slate-200 cursor-pointer hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={form.publicVisibilitySettings?.showPhotos !== false}
                    onChange={(e) =>
                      update('publicVisibilitySettings', {
                        ...form.publicVisibilitySettings,
                        showPhotos: e.target.checked,
                      })
                    }
                    className="rounded text-sky-600"
                  />
                  <span>نمایش تصاویر و آلبوم</span>
                </label>

                <label className="flex items-center gap-2 p-2 bg-white rounded-xl border border-slate-200 cursor-pointer hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={form.publicVisibilitySettings?.showFeatures !== false}
                    onChange={(e) =>
                      update('publicVisibilitySettings', {
                        ...form.publicVisibilitySettings,
                        showFeatures: e.target.checked,
                      })
                    }
                    className="rounded text-sky-600"
                  />
                  <span>نمایش لیست امکانات</span>
                </label>

                <label className="flex items-center gap-2 p-2 bg-white rounded-xl border border-slate-200 cursor-pointer hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={form.publicVisibilitySettings?.showAgentContact !== false}
                    onChange={(e) =>
                      update('publicVisibilitySettings', {
                        ...form.publicVisibilitySettings,
                        showAgentContact: e.target.checked,
                      })
                    }
                    className="rounded text-sky-600"
                  />
                  <span>نمایش تماس و نام مباشر</span>
                </label>
              </div>
            </div>

          </div>
        </Section>
      </form>

      {/* Duplicate Property Alert Modal (Requirement: نمایش کادر خطا با مشخصات، کد، شخص و لینک ملک و شخص ثبت کننده) */}
      <DuplicatePropertyAlertModal
        isOpen={Boolean(duplicateAlert?.isOpen)}
        onClose={() => setDuplicateAlert(null)}
        matchedProperty={duplicateAlert?.matchedProperty || null}
        reasons={duplicateAlert?.reasons || []}
        onViewExisting={(existingId) => {
          setDuplicateAlert(null);
          onViewExisting(existingId);
        }}
        canForceSubmit={activeUser.role === 'manager'}
        onForceSubmit={async () => {
          if (duplicateAlert?.pendingPayload) {
            const p = duplicateAlert.pendingPayload;
            setDuplicateAlert(null);
            await savePayload(p, true);
          }
        }}
      />

      <style>{`
        .input { width: 100%; padding: 0.55rem 0.75rem; border: 1px solid #e2e8f0; border-radius: 0.5rem; background: white; font-size: 0.9rem; outline: none; }
        .input:focus { border-color: #10b981; box-shadow: 0 0 0 3px rgba(16, 185, 129, 0.12); }
      `}</style>
    </div>
  );
}

function Section({ title, icon, action, children }: { title: string; icon: React.ReactNode; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between gap-2 bg-slate-50/80">
        <div className="flex items-center gap-2">
          <span className="text-emerald-600">{icon}</span>
          <h2 className="font-bold text-slate-700 text-sm">{title}</h2>
        </div>
        {action && <div>{action}</div>}
      </div>
      <div className="p-5">{children}</div>
    </section>
  );
}

function Field({ label, required, children, className = '' }: { label: string; required?: boolean; children: React.ReactNode; className?: string }) {
  return (
    <div className={className}>
      <label className="block text-xs font-medium text-slate-600 mb-1.5">
        {label}{required && <span className="text-rose-500 mr-1">*</span>}
      </label>
      {children}
    </div>
  );
}
