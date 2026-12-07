import React, { useState, useMemo, useEffect } from 'react';
import { 
  Building2, 
  Search, 
  Filter, 
  Share2, 
  Plus, 
  RotateCcw, 
  MapPin, 
  Phone, 
  UserCheck, 
  SlidersHorizontal, 
  Eye, 
  Sparkles, 
  ExternalLink, 
  ShieldCheck, 
  Layers, 
  LayoutGrid, 
  Home, 
  Briefcase, 
  Factory, 
  Warehouse, 
  Check, 
  X,
  User,
  ArrowUpDown,
  Send,
  Instagram,
  MessageSquare
} from 'lucide-react';
import { db, useLiveQuery } from '../db/db';
import type { Property, PropertyType, TransactionType, AgentProfile } from '../types';
import { BoardPropertyDetailsModal } from '../components/BoardPropertyDetailsModal';
import { PropertyVisibilitySettingsModal } from '../components/PropertyVisibilitySettingsModal';
import { getActiveUser, setActiveUser, ensureDefaultAgents, type ActiveUserState } from '../utils/activeUserManager';
import { useDebounce } from '../hooks/useDebounce';
import { useSubmitLock } from '../hooks/useSubmitLock';
import { sanitizeUrl } from '../utils/sanitize';
import toast from 'react-hot-toast';

const PROPERTY_CATEGORIES: { value: PropertyType | 'all'; label: string; icon: any }[] = [
  { value: 'all', label: 'همه دسته‌ها', icon: LayoutGrid },
  { value: 'apartment', label: 'آپارتمان و واحد', icon: Building2 },
  { value: 'villa', label: 'ویلا و باغ', icon: Home },
  { value: 'land', label: 'زمین و کلنگی', icon: Layers },
  { value: 'shop', label: 'مغازه و تجاری', icon: Briefcase },
  { value: 'office', label: 'اداری و دفتر کار', icon: Briefcase },
  { value: 'workshop', label: 'کارگاه', icon: Factory },
  { value: 'factory', label: 'کارخانه و صنعتی', icon: Factory },
  { value: 'warehouse', label: 'انبار و سوله', icon: Warehouse },
  { value: 'other', label: 'سایر موارد', icon: Building2 },
];

const TRANSACTION_TYPES: { value: TransactionType | 'all'; label: string }[] = [
  { value: 'all', label: 'همه معاملات' },
  { value: 'sale', label: 'فروش' },
  { value: 'mortgage', label: 'رهن کامل' },
  { value: 'rent_mortgage', label: 'رهن و اجاره' },
  { value: 'rent', label: 'اجاره' },
  { value: 'pre_sale', label: 'پیش‌فروش' },
  { value: 'exchange', label: 'معاوضه' },
];

const AMENITY_TAGS = [
  'آسانسور',
  'پارکینگ',
  'انباری',
  'بالکن / تراس',
  'استخر',
  'سونا',
  'نگهبانی',
  'پکیج',
  'کولر',
  'سند تک‌برگ',
  'بازسازی‌شده',
  'برق ۳ فاز',
  'گاز صنعتی',
  'جرثقیل سقفی',
  'ارتفاع بلند'
];

export default function Board() {
  const settings = useLiveQuery(() => db.settings.get(1));
  const currencyUnit = settings?.currency || 'تومان';
  const properties = useLiveQuery(() => db.properties.toArray()) || [];
  
  // Active User State (مدیریت یا مباشر)
  const [activeUser, setActiveUserState] = useState<ActiveUserState>(getActiveUser());
  const [isSwitchUserModalOpen, setIsSwitchUserModalOpen] = useState(false);

  // Available Agents list
  const [agentsList, setAgentsList] = useState<AgentProfile[]>([]);

  useEffect(() => {
    ensureDefaultAgents().then((agents) => setAgentsList(agents));

    const handler = (e: any) => {
      setActiveUserState(e.detail || getActiveUser());
    };
    window.addEventListener('active_user_changed', handler);
    return () => window.removeEventListener('active_user_changed', handler);
  }, []);

  // Quick share properties modal
  const [isShareManageModalOpen, setIsShareManageModalOpen] = useState(false);

  // Selected property for viewing details
  const [selectedProperty, setSelectedProperty] = useState<Property | null>(null);

  // Selected property for editing visibility
  const [visibilityProperty, setVisibilityProperty] = useState<Property | null>(null);

  // Primary image thumbnails cache
  const [primaryThumbs, setPrimaryThumbs] = useState<Record<number, string>>({});

  useEffect(() => {
    async function loadThumbs() {
      const thumbs: Record<number, string> = {};
      for (const p of properties) {
        if (p.id) {
          const img = (p as any).primaryPhoto || (p as any).images?.[0] || (p as any).photos?.[0];
          if (img) thumbs[p.id] = img;
        }
      }
      setPrimaryThumbs(thumbs);
    }
    loadThumbs();
  }, [properties]);

  // Tab: 'all' vs 'my_shared'
  const [viewTab, setViewTab] = useState<'all' | 'my_shared'>('all');

  // Filter States
  const [searchQuery, setSearchQuery] = useState('');
  const debouncedSearchQuery = useDebounce(searchQuery, 300);
  const [selectedCategory, setSelectedCategory] = useState<PropertyType | 'all'>('all');
  const [selectedTx, setSelectedTx] = useState<TransactionType | 'all'>('all');
  const [filterNeighborhood, setFilterNeighborhood] = useState('');
  const debouncedFilterNeighborhood = useDebounce(filterNeighborhood, 300);
  const [filterAgent, setFilterAgent] = useState('');
  const debouncedFilterAgent = useDebounce(filterAgent, 300);
  const { isLocked, runWithLock } = useSubmitLock();
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [minDeposit, setMinDeposit] = useState('');
  const [maxDeposit, setMaxDeposit] = useState('');
  const [minRent, setMinRent] = useState('');
  const [maxRent, setMaxRent] = useState('');
  const [minArea, setMinArea] = useState('');
  const [maxArea, setMaxArea] = useState('');
  const [bedroomCount, setBedroomCount] = useState<string>('');
  const [selectedAmenities, setSelectedAmenities] = useState<string[]>([]);
  const [sortBy, setSortBy] = useState<'newest' | 'cheapest' | 'expensive' | 'largest'>('newest');
  const [isFilterPanelOpen, setIsFilterPanelOpen] = useState(false);

  // Filtered Properties for Board
  const boardProperties = useMemo(() => {
    return properties.filter((p) => {
      // Must be shared on board (default to true if not explicitly false)
      if (p.isSharedOnBoard === false) return false;

      // Tab filter
      if (viewTab === 'my_shared') {
        if (activeUser.role === 'agent' && activeUser.agentId) {
          if (p.registeredByAgentId !== activeUser.agentId) return false;
        }
      }

      // Category filter
      if (selectedCategory !== 'all') {
        if (selectedCategory === 'workshop' || selectedCategory === 'factory') {
          if (p.propertyType !== selectedCategory && !p.title.includes(selectedCategory === 'factory' ? 'کارخانه' : 'کارگاه')) {
            if (p.propertyType !== selectedCategory) return false;
          }
        } else if (p.propertyType !== selectedCategory) {
          return false;
        }
      }

      // Transaction type filter
      if (selectedTx !== 'all' && p.transactionType !== selectedTx) {
        return false;
      }

      // Neighborhood / Area
      if (debouncedFilterNeighborhood.trim()) {
        const needle = debouncedFilterNeighborhood.toLowerCase().trim();
        const hay = `${p.neighborhood || ''} ${p.address || ''} ${(p as any).locationArea || ''}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }

      // Agent Filter
      if (debouncedFilterAgent.trim()) {
        const agNeedle = debouncedFilterAgent.toLowerCase().trim();
        const agName = (p.registeredByAgentName || '').toLowerCase();
        if (!agName.includes(agNeedle)) return false;
      }

      // Numeric Filters
      if (minPrice && (p.price == null || p.price < Number(minPrice))) return false;
      if (maxPrice && (p.price == null || p.price > Number(maxPrice))) return false;
      if (minDeposit && (p.deposit == null || p.deposit < Number(minDeposit))) return false;
      if (maxDeposit && (p.deposit == null || p.deposit > Number(maxDeposit))) return false;
      if (minRent && (p.rent == null || p.rent < Number(minRent))) return false;
      if (maxRent && (p.rent == null || p.rent > Number(maxRent))) return false;
      if (minArea && (p.area == null || p.area < Number(minArea))) return false;
      if (maxArea && (p.area == null || p.area > Number(maxArea))) return false;

      if (bedroomCount !== '') {
        const b = Number(bedroomCount);
        if (b === 4) {
          if ((p.bedrooms || 0) < 4) return false;
        } else if (p.bedrooms !== b) {
          return false;
        }
      }

      // Amenities filter
      if (selectedAmenities.length > 0) {
        const pFeatures = (p.features || []).map(f => String(f).toLowerCase());
        const hasAll = selectedAmenities.every(req => 
          pFeatures.some(f => f.includes(req.toLowerCase()))
        );
        if (!hasAll) return false;
      }

      // Text Search Query
      if (debouncedSearchQuery.trim()) {
        const q = debouncedSearchQuery.toLowerCase().trim();
        const hay = `${p.code || ''} ${p.title || ''} ${p.neighborhood || ''} ${p.address || ''} ${p.description || ''} ${p.registeredByAgentName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    }).sort((a, b) => {
      if (sortBy === 'newest') return (b.boardSharedAt || b.createdAt || 0) - (a.boardSharedAt || a.createdAt || 0);
      if (sortBy === 'cheapest') return (a.price || a.deposit || 0) - (b.price || b.deposit || 0);
      if (sortBy === 'expensive') return (b.price || b.deposit || 0) - (a.price || a.deposit || 0);
      if (sortBy === 'largest') return (b.area || 0) - (a.area || 0);
      return 0;
    });
  }, [
    properties,
    viewTab,
    activeUser,
    selectedCategory,
    selectedTx,
    debouncedFilterNeighborhood,
    debouncedFilterAgent,
    minPrice,
    maxPrice,
    minDeposit,
    maxDeposit,
    minRent,
    maxRent,
    minArea,
    maxArea,
    bedroomCount,
    selectedAmenities,
    debouncedSearchQuery,
    sortBy,
  ]);

  const formatPrice = (n?: number) => {
    if (n == null || Number.isNaN(n)) return '—';
    return new Intl.NumberFormat('fa-IR').format(n);
  };

  const handleToggleShare = async (property: any) => {
    if (!property.id) return;
    await runWithLock(`toggle-share-${property.id}`, async () => {
      const nextState = property.isSharedOnBoard === false ? true : false;
      try {
        await db.properties.update(property.id, {
          isSharedOnBoard: nextState,
          boardSharedAt: nextState ? Date.now() : undefined,
        });
        toast.success(nextState ? 'ملک در تابلو به اشتراک گذاشته شد' : 'ملک از تابلو برداشته شد');
      } catch {
        toast.error('خطا در به‌روزرسانی وضعیت');
      }
    });
  };

  const handleSwitchRole = (role: 'manager' | 'agent', agent?: AgentProfile) => {
    if (role === 'manager') {
      const state: ActiveUserState = { role: 'manager', agentName: 'مدیریت سامانه' };
      setActiveUser(state);
      setActiveUserState(state);
      toast.success('حالت دسترسی به «مدیریت نرم‌افزار» تغییر یافت (مشاهده تمامی املاک)');
    } else if (agent) {
      const state: ActiveUserState = {
        role: 'agent',
        agentId: agent.id,
        agentName: agent.fullName,
        agentPhone: agent.phone,
      };
      setActiveUser(state);
      setActiveUserState(state);
      toast.success(`دسترسی به مباشر: «${agent.fullName}» تغییر یافت`);
    }
    setIsSwitchUserModalOpen(false);
  };

  return (
    <div className="space-y-5 pb-12" dir="rtl">
      
      {/* Top Banner & Title Area */}
      <div className="bg-gradient-to-r from-slate-900 via-sky-950 to-indigo-950 rounded-3xl p-5 sm:p-7 text-white shadow-lg border border-slate-800 relative overflow-hidden">
        <div className="relative z-10 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-14 h-14 rounded-2xl bg-amber-500/20 border border-amber-400/30 flex items-center justify-center shrink-0 shadow-inner">
              <LayoutGrid size={32} className="text-amber-400" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-black text-white">
                  تابلوی اعلانات و اشتراک‌گذاری املاک
                </h1>
                <span className="text-[11px] bg-amber-400/20 text-amber-300 border border-amber-400/30 px-2.5 py-0.5 rounded-full font-bold">
                  شبکه سراسری مباشران و متقاضیان
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-300 mt-1 max-w-2xl leading-relaxed">
                اشتراک‌گذاری و جستجوی چند فیلتری فایل‌های ملکی: واحد، آپارتمان، زمین، تجاری، اداری، مغازه، کارخانه، کارگاه، انبار و سایر
              </p>
            </div>
          </div>

          {/* Active User Switcher Pill & Actions */}
          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              type="button"
              onClick={() => setIsSwitchUserModalOpen(true)}
              className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-bold transition flex items-center gap-2 cursor-pointer shadow-xs"
              title="تغییر نقش کاربری بین مدیریت نرم‌افزار و مباشران"
            >
              {activeUser.role === 'manager' ? (
                <>
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse"></span>
                  <span>نقش فعال: 👑 مدیریت نرم‌افزار</span>
                </>
              ) : (
                <>
                  <span className="w-2.5 h-2.5 rounded-full bg-sky-400"></span>
                  <span>مباشر: 👤 {activeUser.agentName}</span>
                </>
              )}
              <span className="text-[10px] text-amber-300 underline mr-1">تغییر</span>
            </button>

            <button
              type="button"
              onClick={() => setIsShareManageModalOpen(true)}
              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs transition flex items-center gap-1.5 shadow-md cursor-pointer active:scale-95"
            >
              <Share2 size={15} />
              <span>اشتراک‌گذاری فایل جدید در تابلو</span>
            </button>
          </div>
        </div>
      </div>

      {/* Categories Horizontal Carousel */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
        {PROPERTY_CATEGORIES.map((cat) => {
          const Icon = cat.icon;
          const isSelected = selectedCategory === cat.value;
          return (
            <button
              key={cat.value}
              type="button"
              onClick={() => setSelectedCategory(cat.value)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 shrink-0 border cursor-pointer ${
                isSelected
                  ? 'bg-sky-600 text-white border-sky-600 shadow-md'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50 hover:border-slate-300'
              }`}
            >
              <Icon size={15} className={isSelected ? 'text-white' : 'text-sky-600'} />
              <span>{cat.label}</span>
            </button>
          );
        })}
      </div>

      {/* Advanced Multi-Filter Search Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-4">
        
        {/* Main Search Row */}
        <div className="flex flex-col md:flex-row items-center gap-3">
          
          <div className="relative flex-1 w-full">
            <Search size={18} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="جستجوی سریع بر اساس کد ملک، عنوان، محله، خیابان، توضیحات یا نام مباشر..."
              className="w-full pr-10 pl-4 py-2.5 rounded-xl border border-slate-200 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100 transition"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X size={15} />
              </button>
            )}
          </div>

          {/* Transaction Type Filter */}
          <div className="flex items-center gap-1.5 w-full md:w-auto overflow-x-auto">
            <select
              value={selectedTx}
              onChange={(e) => setSelectedTx(e.target.value as any)}
              className="px-3 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 bg-white focus:outline-none focus:border-sky-500"
            >
              {TRANSACTION_TYPES.map((t) => (
                <option key={t.value} value={t.value}>{t.label}</option>
              ))}
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="px-3 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 bg-white focus:outline-none focus:border-sky-500"
            >
              <option value="newest">مرتب‌سازی: جدیدترین</option>
              <option value="cheapest">ارزان‌ترین</option>
              <option value="expensive">گران‌ترین</option>
              <option value="largest">بیشترین متراژ</option>
            </select>

            <button
              type="button"
              onClick={() => setIsFilterPanelOpen(!isFilterPanelOpen)}
              className={`px-3.5 py-2.5 rounded-xl border text-xs font-bold transition flex items-center gap-1.5 shrink-0 cursor-pointer ${
                isFilterPanelOpen || minPrice || maxPrice || minDeposit || maxDeposit || minRent || maxRent || minArea || maxArea || bedroomCount || selectedAmenities.length > 0 || filterNeighborhood || filterAgent
                  ? 'bg-sky-50 text-sky-700 border-sky-300'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <SlidersHorizontal size={15} />
              <span>فیلترهای پیشرفته</span>
              {(minPrice || maxPrice || minDeposit || maxDeposit || minRent || maxRent || minArea || maxArea || bedroomCount || selectedAmenities.length > 0 || filterNeighborhood || filterAgent) && (
                <span className="w-2 h-2 rounded-full bg-sky-600"></span>
              )}
            </button>
          </div>

        </div>

        {/* Collapsible Advanced Multi-Filter Options */}
        {isFilterPanelOpen && (
          <div className="pt-4 border-t border-slate-100 space-y-4 text-xs animate-in slide-in-from-top-2 duration-200">
            
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
              
              {/* محله / منطقه */}
              <div>
                <label className="block text-slate-600 font-bold mb-1">محله یا محدوده:</label>
                <input
                  type="text"
                  value={filterNeighborhood}
                  onChange={(e) => setFilterNeighborhood(e.target.value)}
                  placeholder="مثال: نیاوران، سجاد، شهرک صنعتی..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
                />
              </div>

              {/* مباشر ثبت‌کننده */}
              <div>
                <label className="block text-slate-600 font-bold mb-1">مباشر / مشاور ثبت‌کننده:</label>
                <input
                  type="text"
                  value={filterAgent}
                  onChange={(e) => setFilterAgent(e.target.value)}
                  placeholder="نام مشاور یا مباشر..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
                />
              </div>

              {/* متراژ از ... تا ... */}
              <div>
                <label className="block text-slate-600 font-bold mb-1">متراژ (متر مربع):</label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    value={minArea}
                    onChange={(e) => setMinArea(e.target.value)}
                    placeholder="از"
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs"
                  />
                  <span className="text-slate-400">تا</span>
                  <input
                    type="number"
                    value={maxArea}
                    onChange={(e) => setMaxArea(e.target.value)}
                    placeholder="تا"
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs"
                  />
                </div>
              </div>

              {/* تعداد خواب */}
              <div>
                <label className="block text-slate-600 font-bold mb-1">تعداد اتاق / خواب:</label>
                <select
                  value={bedroomCount}
                  onChange={(e) => setBedroomCount(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs bg-white"
                >
                  <option value="">همه</option>
                  <option value="0">بدون خواب / فلت</option>
                  <option value="1">۱ خواب</option>
                  <option value="2">۲ خواب</option>
                  <option value="3">۳ خواب</option>
                  <option value="4">۴ خواب و بیشتر</option>
                </select>
              </div>

              {/* قیمت فروش */}
              <div>
                <label className="block text-slate-600 font-bold mb-1">قیمت فروش ({currencyUnit}):</label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    value={minPrice}
                    onChange={(e) => setMinPrice(e.target.value)}
                    placeholder="حداقل"
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs"
                  />
                  <span className="text-slate-400">تا</span>
                  <input
                    type="number"
                    value={maxPrice}
                    onChange={(e) => setMaxPrice(e.target.value)}
                    placeholder="حداکثر"
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs"
                  />
                </div>
              </div>

              {/* رهن / ودیعه */}
              <div>
                <label className="block text-slate-600 font-bold mb-1">ودیعه / رهن ({currencyUnit}):</label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    value={minDeposit}
                    onChange={(e) => setMinDeposit(e.target.value)}
                    placeholder="حداقل"
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs"
                  />
                  <span className="text-slate-400">تا</span>
                  <input
                    type="number"
                    value={maxDeposit}
                    onChange={(e) => setMaxDeposit(e.target.value)}
                    placeholder="حداکثر"
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs"
                  />
                </div>
              </div>

              {/* اجاره ماهانه */}
              <div>
                <label className="block text-slate-600 font-bold mb-1">اجاره ماهانه ({currencyUnit}):</label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    value={minRent}
                    onChange={(e) => setMinRent(e.target.value)}
                    placeholder="حداقل"
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs"
                  />
                  <span className="text-slate-400">تا</span>
                  <input
                    type="number"
                    value={maxRent}
                    onChange={(e) => setMaxRent(e.target.value)}
                    placeholder="حداکثر"
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs"
                  />
                </div>
              </div>

            </div>

            {/* Amenities Multi-Checkboxes */}
            <div>
              <label className="block text-slate-600 font-bold mb-1.5">امکانات رفاهی و ویژگی‌ها:</label>
              <div className="flex flex-wrap gap-1.5">
                {AMENITY_TAGS.map((tag) => {
                  const active = selectedAmenities.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => {
                        setSelectedAmenities((prev) =>
                          active ? prev.filter((t) => t !== tag) : [...prev, tag]
                        );
                      }}
                      className={`px-2.5 py-1 rounded-lg border transition text-[11px] ${
                        active
                          ? 'bg-sky-600 text-white border-sky-600 font-bold'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {active ? `✓ ${tag}` : tag}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Clear All Filters */}
            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedCategory('all');
                  setSelectedTx('all');
                  setFilterNeighborhood('');
                  setFilterAgent('');
                  setMinPrice('');
                  setMaxPrice('');
                  setMinDeposit('');
                  setMaxDeposit('');
                  setMinRent('');
                  setMaxRent('');
                  setMinArea('');
                  setMaxArea('');
                  setBedroomCount('');
                  setSelectedAmenities([]);
                }}
                className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold text-xs flex items-center gap-1.5 transition"
              >
                <RotateCcw size={13} />
                <span>پاکسازی تمام فیلترها</span>
              </button>
            </div>

          </div>
        )}

        {/* Results Counter & View Tab */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pt-2 border-t border-slate-100 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <span className="font-bold text-slate-700">
              نمایش <strong className="text-sky-700">{boardProperties.length}</strong> فایل ملکی در تابلو
            </span>
            {viewTab === 'my_shared' && (
              <span className="bg-sky-100 text-sky-800 px-2 py-0.5 rounded-md font-bold text-[10px]">
                فقط فایل‌های ثبت شده توسط من
              </span>
            )}
          </div>

          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setViewTab('all')}
              className={`px-3 py-1 rounded-lg font-bold transition ${
                viewTab === 'all' ? 'bg-white text-slate-800 shadow-2xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              همه فایل‌های تابلو
            </button>
            <button
              type="button"
              onClick={() => setViewTab('my_shared')}
              className={`px-3 py-1 rounded-lg font-bold transition ${
                viewTab === 'my_shared' ? 'bg-white text-slate-800 shadow-2xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              فایل‌های من در تابلو
            </button>
          </div>
        </div>

      </div>

      {/* Property Cards Grid */}
      {boardProperties.length === 0 ? (
        <div className="bg-white rounded-3xl border border-dashed border-slate-300 p-12 text-center text-slate-500 space-y-3">
          <div className="w-16 h-16 rounded-2xl bg-amber-50 text-amber-500 flex items-center justify-center mx-auto">
            <LayoutGrid size={36} />
          </div>
          <h3 className="text-base font-bold text-slate-800">هیچ فایلی با این مشخصات در تابلو یافت نشد</h3>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            می‌توانید فیلترهای جستجو را بازنشانی کنید یا با دکمه «اشتراک‌گذاری فایل جدید در تابلو»، املاک خود را اضافه نمایید.
          </p>
          <button
            type="button"
            onClick={() => setIsShareManageModalOpen(true)}
            className="mt-2 px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs inline-flex items-center gap-1.5 shadow-md transition"
          >
            <Share2 size={15} />
            <span>اشتراک‌گذاری املاک در تابلو</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {boardProperties.map((p) => {
            const vis = p.publicVisibilitySettings || {};
            const thumb = sanitizeUrl(primaryThumbs[p.id!]);
            
            // Resolve agent details and messenger IDs (Requirement: پیام‌رسان‌های روبیکا، بله، تلگرام و اینستاگرام)
            const matchedAgent = agentsList.find(a => a.id === p.registeredByAgentId) || settings?.agents?.find(a => a.id === p.registeredByAgentId);
            const agentName = p.registeredByAgentName || matchedAgent?.fullName || settings?.agencyName || 'مدیریت املاک';
            const agentPhone = p.registeredByAgentPhone || matchedAgent?.phone || settings?.phone1 || '';

            const rubikaId = matchedAgent?.rubikaId || (agentPhone ? agentPhone.replace(/^0/, '') : '') || settings?.rubikaAgencyId;
            const baleId = matchedAgent?.baleId || agentPhone || settings?.baleAgencyId;
            const telegramId = matchedAgent?.telegramId || agentPhone || settings?.telegramAgencyId;
            const instagramId = matchedAgent?.instagramId || settings?.instagramAgencyId || settings?.instagramSettings?.username;

            return (
              <article
                key={p.id}
                className="bg-white rounded-2xl border border-slate-200/90 shadow-sm hover:shadow-md transition-all duration-200 overflow-hidden flex flex-col group"
              >
                {/* Image Banner */}
                <div 
                  className="aspect-[16/10] bg-slate-100 relative overflow-hidden cursor-pointer"
                  onClick={() => setSelectedProperty(p)}
                >
                  {thumb && vis.showPhotos !== false ? (
                    <img
                      src={thumb}
                      alt={p.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      loading="lazy"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center text-slate-300 bg-slate-50">
                      <Building2 size={40} />
                      <span className="text-[10px] text-slate-400 mt-1">
                        {vis.showPhotos === false ? 'تصاویر مخفی است' : 'فاقد تصویر'}
                      </span>
                    </div>
                  )}

                  {/* Property Category Badge */}
                  <div className="absolute top-2.5 right-2.5 bg-slate-900/80 backdrop-blur-xs text-white text-[11px] font-bold px-2.5 py-0.5 rounded-lg shadow-sm">
                    {p.propertyType === 'apartment' ? 'آپارتمان' :
                     p.propertyType === 'shop' ? 'مغازه / تجاری' :
                     p.propertyType === 'office' ? 'اداری' :
                     p.propertyType === 'land' ? 'زمین' :
                     p.propertyType === 'factory' ? 'کارخانه' :
                     p.propertyType === 'workshop' ? 'کارگاه' :
                     p.propertyType === 'warehouse' ? 'انبار' :
                     p.propertyType === 'villa' ? 'ویلا' : 'ملک'}
                  </div>

                  {/* Transaction Type Badge */}
                  <div className="absolute top-2.5 left-2.5 bg-emerald-600 text-white text-[10px] font-bold px-2.5 py-0.5 rounded-lg shadow-sm">
                    {p.transactionType === 'sale' ? 'فروش' :
                     p.transactionType === 'mortgage' ? 'رهن کامل' :
                     p.transactionType === 'rent_mortgage' ? 'رهن و اجاره' :
                     p.transactionType === 'rent' ? 'اجاره' :
                     p.transactionType === 'pre_sale' ? 'پیش‌فروش' : 'معاوضه'}
                  </div>

                  {/* Property Code */}
                  <div className="absolute bottom-2 right-2.5 bg-white/90 backdrop-blur-xs text-slate-800 text-[10px] font-mono font-bold px-2 py-0.5 rounded-md shadow-2xs">
                    {p.code || '—'}
                  </div>
                </div>

                {/* Card Content */}
                <div className="p-4 flex-1 space-y-3 flex flex-col justify-between">
                  <div>
                    <h3 
                      onClick={() => setSelectedProperty(p)}
                      className="font-bold text-slate-900 text-sm leading-snug line-clamp-1 hover:text-sky-700 cursor-pointer transition"
                    >
                      {p.title}
                    </h3>

                    {/* Location */}
                    <div className="flex items-center gap-1 text-slate-500 text-[11px] mt-1.5">
                      <MapPin size={12} className="text-rose-500 shrink-0" />
                      <span className="line-clamp-1">
                        {p.neighborhood || 'محدوده نامشخص'}
                        {vis.showExactAddress && p.address ? ` · ${p.address}` : ''}
                      </span>
                    </div>

                    {/* Specs Pills */}
                    <div className="flex items-center gap-2 mt-2.5 text-[11px] text-slate-600">
                      {p.area != null && (
                        <span className="bg-slate-100 px-2 py-0.5 rounded-md font-bold">
                          {p.area} متر
                        </span>
                      )}
                      {p.bedrooms != null && (
                        <span className="bg-slate-100 px-2 py-0.5 rounded-md">
                          {p.bedrooms} خواب
                        </span>
                      )}
                      {p.floor != null && (
                        <span className="bg-slate-100 px-2 py-0.5 rounded-md">
                          طبقه {p.floor}
                        </span>
                      )}
                      {p.yearBuilt != null && (
                        <span className="bg-slate-100 px-2 py-0.5 rounded-md">
                          ساخت {p.yearBuilt}
                        </span>
                      )}
                    </div>

                    {/* Price / Rent Display */}
                    <div className="mt-3 pt-2.5 border-t border-slate-100 text-xs">
                      {vis.showPrice !== false ? (
                        <>
                          {p.transactionType === 'sale' && p.price != null && (
                            <div className="flex items-center justify-between">
                              <span className="text-slate-500 text-[11px]">قیمت فروش:</span>
                              <span className="font-black text-emerald-700 text-sm">
                                {formatPrice(p.price)} <small className="text-[10px] font-normal">{currencyUnit}</small>
                              </span>
                            </div>
                          )}
                          {(p.transactionType === 'rent' || p.transactionType === 'rent_mortgage' || p.transactionType === 'mortgage') && (
                            <div className="space-y-0.5">
                              {p.deposit != null && (
                                <div className="flex items-center justify-between">
                                  <span className="text-slate-500 text-[11px]">ودیعه:</span>
                                  <span className="font-bold text-sky-800 text-xs">
                                    {formatPrice(p.deposit)} {currencyUnit}
                                  </span>
                                </div>
                              )}
                              {p.rent != null && (
                                <div className="flex items-center justify-between">
                                  <span className="text-slate-500 text-[11px]">اجاره:</span>
                                  <span className="font-bold text-indigo-800 text-xs">
                                    {formatPrice(p.rent)} {currencyUnit}
                                  </span>
                                </div>
                              )}
                            </div>
                          )}
                        </>
                      ) : (
                        <div className="text-amber-800 bg-amber-50 px-2 py-1 rounded-lg text-center font-bold text-[11px]">
                          قیمت توافقی (تماس بگیرید)
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Registering Agent & Contact Footer (Requirement 9) */}
                  <div className="pt-3 border-t border-slate-100 mt-2">
                    <div className="bg-slate-50 rounded-xl p-2.5 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center font-bold text-xs shrink-0 shadow-2xs">
                          <UserCheck size={16} />
                        </div>
                        <div className="truncate">
                          <div className="text-[10px] text-slate-400 font-bold">مباشر ثبت‌کننده:</div>
                          <div className="font-bold text-slate-800 text-xs truncate max-w-[120px]">
                            {agentName}
                          </div>
                        </div>
                      </div>

                      {/* Quick Communication & Messengers */}
                      <div className="flex items-center gap-1">
                        {agentPhone && (
                          <a
                            href={`tel:${agentPhone}`}
                            className="p-1.5 rounded-lg bg-emerald-100 text-emerald-800 hover:bg-emerald-200 transition"
                            title={`تماس تلفنی با مباشر (${agentPhone})`}
                          >
                            <Phone size={14} />
                          </a>
                        )}

                        {rubikaId && (
                          <a
                            href={`https://rubika.ir/${rubikaId.replace(/^@/, '')}`}
                            target="_blank"
                            rel="noreferrer"
                            className="p-1.5 rounded-lg bg-purple-100 text-purple-800 hover:bg-purple-200 transition"
                            title={`روبیکا: @${rubikaId}`}
                          >
                            <span className="text-[10px] font-bold">روبیکا</span>
                          </a>
                        )}

                        {baleId && (
                          <a
                            href={`https://ble.ir/${baleId.replace(/^@/, '')}`}
                            target="_blank"
                            rel="noreferrer"
                            className="p-1.5 rounded-lg bg-emerald-100 text-emerald-800 hover:bg-emerald-200 transition"
                            title={`پیام‌رسان بله: @${baleId}`}
                          >
                            <Send size={13} />
                          </a>
                        )}

                        {telegramId && (
                          <a
                            href={`https://t.me/${telegramId.replace(/^@/, '')}`}
                            target="_blank"
                            rel="noreferrer"
                            className="p-1.5 rounded-lg bg-sky-100 text-sky-800 hover:bg-sky-200 transition"
                            title={`تلگرام: @${telegramId}`}
                          >
                            <Send size={13} />
                          </a>
                        )}

                        {instagramId && (
                          <a
                            href={`https://instagram.com/${instagramId.replace(/^@/, '')}`}
                            target="_blank"
                            rel="noreferrer"
                            className="p-1.5 rounded-lg bg-pink-100 text-pink-800 hover:bg-pink-200 transition"
                            title={`اینستاگرام: @${instagramId}`}
                          >
                            <Instagram size={13} />
                          </a>
                        )}
                      </div>
                    </div>

                    {/* Actions Row */}
                    <div className="flex items-center gap-1.5 mt-2.5">
                      <button
                        type="button"
                        onClick={() => setSelectedProperty(p)}
                        className="flex-1 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs transition flex items-center justify-center gap-1 shadow-2xs cursor-pointer"
                      >
                        <Eye size={13} />
                        <span>مشاهده مشخصات و مباشر</span>
                      </button>

                      {/* Visibility settings & Unshare for manager or registered agent */}
                      <button
                        type="button"
                        onClick={() => setVisibilityProperty(p)}
                        className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 transition cursor-pointer"
                        title="تنظیمات سطح نمایش اطلاعات برای دیگران"
                      >
                        <ShieldCheck size={15} />
                      </button>
                    </div>
                  </div>

                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Details Showcase Modal */}
      <BoardPropertyDetailsModal
        isOpen={Boolean(selectedProperty)}
        onClose={() => setSelectedProperty(null)}
        property={selectedProperty}
        settings={settings}
        primaryThumb={selectedProperty ? primaryThumbs[selectedProperty.id!] : undefined}
      />

      {/* Visibility Settings Modal */}
      <PropertyVisibilitySettingsModal
        isOpen={Boolean(visibilityProperty)}
        onClose={() => setVisibilityProperty(null)}
        property={visibilityProperty}
        onUpdated={(up) => {
          // Trigger re-render
        }}
      />

      {/* Quick Share Modal: Let user toggle their properties onto the board */}
      {isShareManageModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in" dir="rtl">
          <div className="bg-white rounded-3xl shadow-2xl max-w-xl w-full border border-slate-200 overflow-hidden flex flex-col max-h-[85vh]">
            <div className="bg-gradient-to-r from-sky-800 to-indigo-900 p-4 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Share2 size={20} />
                <h3 className="font-bold text-sm">اشتراک‌گذاری املاک در تابلوی اعلانات</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsShareManageModalOpen(false)}
                className="p-1 rounded-lg text-white/80 hover:text-white hover:bg-white/10"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-2.5">
              <p className="text-xs text-slate-500">
                هر ملکی که تمایل دارید در منوی تابلو برای سایر مشاوران و مراجعین قابل مشاهده باشد را روشن نمایید:
              </p>

              {properties.map((prop) => {
                const isShared = prop.isSharedOnBoard !== false;
                return (
                  <div
                    key={prop.id}
                    className="p-3 rounded-xl border border-slate-200 flex items-center justify-between hover:bg-slate-50 transition"
                  >
                    <div>
                      <div className="font-bold text-xs text-slate-800">{prop.title}</div>
                      <div className="text-[10px] text-slate-500 mt-0.5">
                        کد: {prop.code || '—'} · {prop.neighborhood || 'محدوده نامشخص'}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={isLocked(`toggle-share-${prop.id}`)}
                      onClick={() => handleToggleShare(prop)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1 disabled:opacity-50 ${
                        isShared
                          ? 'bg-amber-100 text-amber-900 hover:bg-amber-200'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {isShared ? '✓ اشتراک در تابلو فعال' : 'اشتراک‌گذاری'}
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="p-3 bg-slate-50 border-t border-slate-200 text-left">
              <button
                type="button"
                onClick={() => setIsShareManageModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-sky-600 text-white font-bold text-xs hover:bg-sky-700 transition"
              >
                بستن و بازگشت به تابلو
              </button>
            </div>
          </div>
        </div>
      )}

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
                بر اساس نیازمندی سیستم: مباشر فقط به املاک ثبت‌شده توسط خود دسترسی دارد و مدیریت قابلیت مشاهده تمامی ملک‌ها را داراست.
              </p>

              {/* Manager Option */}
              <div
                onClick={() => handleSwitchRole('manager')}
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
                یا انتخاب مباشر جهت بررسی دسترسی اختصاصی:
              </div>

              {/* Agents List */}
              <div className="space-y-2 max-h-56 overflow-y-auto">
                {agentsList.map((agent) => {
                  const isCur = activeUser.role === 'agent' && activeUser.agentId === agent.id;
                  return (
                    <div
                      key={agent.id}
                      onClick={() => handleSwitchRole('agent', agent)}
                      className={`p-3 rounded-xl border transition cursor-pointer flex items-center justify-between ${
                        isCur
                          ? 'bg-sky-50 border-sky-500 shadow-xs'
                          : 'bg-white border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-lg bg-sky-100 text-sky-800 flex items-center justify-center font-bold text-xs">
                          <User size={15} />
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

    </div>
  );
}
