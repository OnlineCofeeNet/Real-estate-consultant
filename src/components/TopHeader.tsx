import React, { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { 
  Clock, 
  Calendar as CalendarIcon, 
  Building2, 
  Users, 
  Database, 
  Settings, 
  Info, 
  Sparkles, 
  Infinity as InfinityIcon,
  ShieldCheck,
  CheckCircle2,
  Type,
  Sliders,
  BarChart3,
  BellRing,
  Mail,
  Calculator,
  EyeOff,
  Menu,
  Terminal
} from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { toPersianDigits } from '../utils/format';
import { InAppNotificationCenter } from './InAppNotificationCenter';
import { RealEstateCalculatorWidget } from './RealEstateCalculatorWidget';
import { DeepSeekAiAssistantModal } from './DeepSeekAiAssistantModal';
import { UserMenu } from './AuthGate';
import { getSession, canAccess } from '../services/auth';
import { isGlassEnvironment } from '../utils/themeManager';

interface TopHeaderProps {
  onOpenFontModal?: () => void;
  onOpenMenuModal?: () => void;
  onOpenShortcutsModal?: () => void;
  onHide?: () => void;
  onToggleDrawer?: () => void;
  drawerSide?: 'left' | 'right';
}

export const TopHeader: React.FC<TopHeaderProps> = ({ 
  onOpenFontModal, 
  onOpenMenuModal,
  onOpenShortcutsModal,
  onHide,
  onToggleDrawer,
  drawerSide = 'right'
}) => {
  const location = useLocation();
  const settings = useLiveQuery(() => db.settings.get(1));
  const propertiesCount = useLiveQuery(() => db.properties.count()) || 0;
  const customersCount = useLiveQuery(() => db.customers.count()) || 0;

  const [isCalculatorOpen, setIsCalculatorOpen] = useState(false);
  const [isDeepSeekOpen, setIsDeepSeekOpen] = useState(false);
  const session = getSession();
  const userRole = session?.role || 'user';
  const canOpenSettings = canAccess(userRole, 'settings');
  const isDeveloper = userRole === 'developer';
  const isGlassMode = isGlassEnvironment(settings);

  const [currentDateTime, setCurrentDateTime] = useState<{
    dateStr: string;
    dayName: string;
    timeStr: string;
    solarYear: string;
  }>({
    dateStr: '',
    dayName: '',
    timeStr: '',
    solarYear: ''
  });

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      
      // تاریخ شمسی با فرمت رسمی فارسی
      const formatter = new Intl.DateTimeFormat('fa-IR', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric'
      });
      const parts = formatter.formatToParts(now);
      const weekday = parts.find(p => p.type === 'weekday')?.value || '';
      const day = parts.find(p => p.type === 'day')?.value || '';
      const month = parts.find(p => p.type === 'month')?.value || '';
      const year = parts.find(p => p.type === 'year')?.value || '';
      
      const fullDate = `${day} ${month} ${year}`;

      // ساعت دیجیتال به فارسی
      const timeString = now.toLocaleTimeString('fa-IR', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false
      });

      setCurrentDateTime({
        dateStr: fullDate,
        dayName: weekday,
        timeStr: timeString,
        solarYear: year
      });
    };

    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  return (
    <>
      <header className={`${
        isGlassMode
          ? (settings?.darkMode
            ? 'bg-slate-900/55 backdrop-blur-2xl border-b border-white/15 shadow-lg'
            : 'bg-white/55 backdrop-blur-2xl border-b border-white/60 shadow-sm')
          : 'bg-white/95 backdrop-blur-md border-b border-slate-200/90 shadow-2xs'
      } z-10 px-3 sm:px-6 py-2.5 transition-all`}>
        <div className="flex flex-col md:flex-row items-center justify-between gap-3">
          
          {/* سمت اول: تاریخ و ساعت زنده در یک جهت و کاملاً در کنار یکدیگر با کادربندی شیک */}
          <div className="flex items-center gap-2 sm:gap-3 w-full md:w-auto justify-between md:justify-start">
            
            {/* دکمه منوی کشویی چپ (در صورت تنظیم منوی کشویی چپ) */}
            {onToggleDrawer && drawerSide === 'left' && (
              <button
                type="button"
                onClick={onToggleDrawer}
                className="p-1.5 sm:px-2.5 sm:py-1.5 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 transition-colors flex items-center gap-1.5 cursor-pointer shadow-2xs font-bold text-xs shrink-0"
                title="باز کردن منوی کشویی چپ"
              >
                <Menu size={16} className="text-emerald-700" />
                <span className="hidden sm:inline">منوی کشویی</span>
              </button>
            )}

            {/* کادر یکپارچه ساعت و تاریخ کنار یکدیگر */}
            <div className="flex items-center gap-2.5 bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 text-white px-3.5 py-1.5 rounded-2xl shadow-sm border border-slate-700/80">
              {/* تاریخ شمسی */}
              <div className="flex items-center gap-1.5 text-xs">
                <span className="p-1 rounded-lg bg-emerald-500/20 text-emerald-400">
                  <CalendarIcon size={14} />
                </span>
                <span className="font-bold text-white">{currentDateTime.dayName}</span>
                <span className="text-slate-500">|</span>
                <span className="font-semibold text-emerald-300 font-mono">{currentDateTime.dateStr}</span>
              </div>

              {/* خط جداکننده */}
              <div className="h-4 w-px bg-slate-700" />

              {/* ساعت دیجیتال کنار تاریخ */}
              <div className="flex items-center gap-1 font-mono font-bold text-xs sm:text-sm text-emerald-400 tracking-wider" dir="ltr">
                <Clock size={14} className="text-emerald-400 animate-pulse" />
                <span>{currentDateTime.timeStr || '--:--:--'}</span>
              </div>
            </div>

            {/* نشان ظرفیت نامحدود پایگاه داده */}
            <div className="hidden lg:flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 border border-emerald-200 rounded-2xl text-[11px] text-emerald-800 font-bold">
              <InfinityIcon size={14} className="text-emerald-600" />
              <span>ظرفیت: نامحدود ∞</span>
            </div>
          </div>

          {/* سمت دوم: نام مشاور املاک به همراه ابزارها و دکمه‌های هدر */}
          <div className="flex items-center gap-2 sm:gap-2.5 w-full md:w-auto justify-between md:justify-end text-xs">
            
            {/* دکمه منوی کشویی راست (در صورت تنظیم منوی کشویی راست) */}
            {onToggleDrawer && drawerSide === 'right' && (
              <button
                type="button"
                onClick={onToggleDrawer}
                className="p-1.5 sm:px-2.5 sm:py-1.5 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 transition-colors flex items-center gap-1.5 cursor-pointer shadow-2xs font-bold text-xs shrink-0"
                title="باز کردن منوی کشویی راست"
              >
                <Menu size={16} className="text-emerald-700" />
                <span className="hidden sm:inline">منوی کشویی</span>
              </button>
            )}

            {/* کادر اختصاصی نام مشاور املاک */}
            <div className="flex items-center gap-2 bg-gradient-to-r from-emerald-50 via-teal-50 to-slate-50 border border-emerald-300/80 px-3.5 py-1.5 rounded-2xl shadow-2xs">
              {settings?.logoBase64 ? (
                <img src={settings.logoBase64} alt="لوگو" className="w-5 h-5 object-contain rounded-md" />
              ) : (
                <div className="w-5 h-5 rounded-md bg-emerald-600 text-white flex items-center justify-center font-bold text-[10px] shadow-xs">
                  <Building2 size={12} />
                </div>
              )}
              <div className="flex items-center gap-1.5">
                <span className="font-extrabold text-xs sm:text-sm text-slate-900 tracking-tight">
                  {settings?.agencyName || 'مشاورین املاک فراز'}
                </span>
                {settings?.licenseCode && (
                  <span className="hidden xl:inline text-[10px] bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full font-mono font-bold border border-emerald-200">
                    کد: {toPersianDigits(settings.licenseCode)}
                  </span>
                )}
              </div>
            </div>

            {/* شمارنده‌های آمار املاک و مشتریان */}
            <div className="hidden sm:flex items-center gap-1.5 text-[11px]">
              <Link 
                to="/properties" 
                className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl border transition-all ${
                  location.pathname === '/properties'
                    ? 'bg-sky-600 text-white border-sky-600 font-bold shadow-xs'
                    : 'bg-sky-50 text-sky-800 border-sky-200 hover:bg-sky-100'
                }`}
                title="املاک و فایل‌ها"
              >
                <Building2 size={13} className={location.pathname === '/properties' ? 'text-white' : 'text-sky-600'} />
                <span>املاک:</span>
                <span className="font-mono font-bold">{toPersianDigits(propertiesCount)}</span>
              </Link>

              <Link 
                to="/customers" 
                className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl border transition-all ${
                  location.pathname === '/customers'
                    ? 'bg-emerald-600 text-white border-emerald-600 font-bold shadow-xs'
                    : 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                }`}
                title="مشتریان"
              >
                <Users size={13} className={location.pathname === '/customers' ? 'text-white' : 'text-emerald-600'} />
                <span>مشتریان:</span>
                <span className="font-mono font-bold">{toPersianDigits(customersCount)}</span>
              </Link>
            </div>

            {/* دکمه دستیار هوش مصنوعی DeepSeek */}
            <button
              type="button"
              onClick={() => setIsDeepSeekOpen(true)}
              className="px-2.5 py-1.5 bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-700 hover:from-blue-700 hover:to-indigo-800 text-white rounded-xl font-bold text-xs flex items-center gap-1.5 shadow-xs transition-all cursor-pointer ring-1 ring-blue-400/40"
              title="دستیار هوش مصنوعی DeepSeek (نگارش آگهی، استدلال حقوقی و قراردادها)"
            >
              <Sparkles size={14} className="text-yellow-300 animate-pulse" />
              <span className="hidden sm:inline">هوش مصنوعی DeepSeek</span>
              <span className="sm:hidden font-mono text-[10px]">DeepSeek</span>
            </button>

            {/* دکمه ابزارک ماشین‌حساب تخصصی املاک */}
            <button
              type="button"
              onClick={() => setIsCalculatorOpen(true)}
              className="px-2.5 py-1.5 bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-300 text-amber-900 hover:bg-amber-100 rounded-xl font-bold text-xs flex items-center gap-1 shadow-2xs transition-all cursor-pointer"
              title="ماشین‌حساب کمیسیون، مالیات ارزش افزوده و سود خالص"
            >
              <Calculator size={15} className="text-amber-700" />
              <span className="hidden sm:inline">ماشین‌حساب</span>
            </button>

            {/* In-App Live Notifications Center */}
            <InAppNotificationCenter />

            {/* Authenticated User Menu & Profile */}
            <UserMenu />

            {/* Menu Customizer Button */}
            {onOpenMenuModal && (
              <button
                type="button"
                onClick={onOpenMenuModal}
                className="p-1.5 sm:px-2.5 sm:py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all border bg-slate-50 text-purple-700 border-purple-200 hover:bg-purple-50 shadow-2xs cursor-pointer"
                title="پنهان و نمایش منوهای سامانه"
              >
                <Sliders size={15} className="text-purple-600" />
                <span className="hidden lg:inline">منوها</span>
              </button>
            )}

            {/* Font Selector Button */}
            {onOpenFontModal && (
              <button
                type="button"
                onClick={onOpenFontModal}
                className="p-1.5 sm:px-2.5 sm:py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all border bg-slate-50 text-emerald-800 border-emerald-200 hover:bg-emerald-50 shadow-2xs cursor-pointer"
                title="مدیریت و افزودن انواع فونت‌ها"
              >
                <Type size={15} className="text-emerald-600" />
                <span className="hidden lg:inline">فونت</span>
              </button>
            )}

            {/* Quick Navigation: Correspondence */}
            <Link
              to="/correspondence"
              className={`p-1.5 sm:px-2.5 sm:py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all border ${
                location.pathname === '/correspondence'
                  ? 'bg-violet-600 text-white border-violet-600 shadow-xs'
                  : 'bg-violet-50/70 text-violet-800 border-violet-200 hover:bg-violet-100'
              }`}
              title="مکاتبات اداری و نامه‌نگاری رسمی"
            >
              <Mail size={15} className={location.pathname === '/correspondence' ? 'text-white' : 'text-violet-600'} />
              <span className="hidden xl:inline">مکاتبات</span>
            </Link>

            {/* Developer AI Console Button (Exclusive to User 1: development) */}
            {isDeveloper && (
              <Link
                to="/dev-ai"
                className={`p-1.5 sm:px-2.5 sm:py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all border ${
                  location.pathname === '/dev-ai'
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                    : 'bg-indigo-50 text-indigo-800 border-indigo-200 hover:bg-indigo-100'
                }`}
                title="کنسول هوش مصنوعی و عیب‌یابی توسعه‌دهنده"
              >
                <Terminal size={15} className={location.pathname === '/dev-ai' ? 'text-white' : 'text-indigo-600'} />
                <span className="hidden lg:inline">کنسول توسعه AI</span>
              </Link>
            )}

            {/* Settings Button (Hidden for standard user role) */}
            {canOpenSettings && (
              <Link
                to="/settings"
                className={`p-1.5 sm:px-2.5 sm:py-1.5 rounded-xl border text-slate-600 hover:text-slate-900 transition-colors ${
                  location.pathname === '/settings'
                    ? 'bg-slate-200 border-slate-300 font-bold'
                    : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                }`}
                title="تنظیمات سامانه"
              >
                <Settings size={16} />
              </Link>
            )}

            {/* قابلیت عدم نمایش منوی بالایی (پنهان‌سازی هدر) */}
            {onHide && (
              <button
                type="button"
                onClick={onHide}
                className="p-1.5 rounded-xl border border-slate-200 bg-slate-50 text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                title="عدم نمایش منوی بالایی (پنهان‌سازی هدر) - قابلیت فعال‌سازی مجدد در هر لحظه"
              >
                <EyeOff size={15} />
              </button>
            )}

          </div>

        </div>
      </header>

      {/* Floating/Modal Real Estate Calculator */}
      <RealEstateCalculatorWidget
        isOpen={isCalculatorOpen}
        onClose={() => setIsCalculatorOpen(false)}
      />

      {/* DeepSeek AI Real Estate Assistant Modal */}
      <DeepSeekAiAssistantModal
        isOpen={isDeepSeekOpen}
        onClose={() => setIsDeepSeekOpen(false)}
      />
    </>
  );
};
