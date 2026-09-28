import React, { useState } from 'react';
import { 
  Building2, 
  Phone, 
  MapPin, 
  Mail, 
  Globe, 
  Send, 
  CheckCircle2, 
  ShieldCheck, 
  Database, 
  Clock, 
  Info, 
  PhoneCall, 
  Smartphone, 
  Edit3, 
  ExternalLink,
  MessageCircle,
  Copy,
  Check,
  Layers,
  Sparkles,
  Infinity as InfinityIcon,
  HelpCircle
} from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { toPersianDigits } from '../utils/format';

export const About: React.FC = () => {
  const settings = useLiveQuery(() => db.settings.get(1));
  const propertiesCount = useLiveQuery(() => db.properties.count()) || 0;
  const customersCount = useLiveQuery(() => db.customers.count()) || 0;
  const contractsCount = useLiveQuery(() => db.contracts.count()) || 0;

  const [copiedField, setCopiedField] = useState<string | null>(null);

  const agencyName = settings?.agencyName || 'سامانه جامع مشاورین املاک فراز';
  const agencySlogan = settings?.slogan || 'پیشرو در خدمات نوین ملکی، صداقت و آرامش در معاملات';
  const phone1 = settings?.phone1 || '۰۲۱-۸۸۸۸۹۹۹۹';
  const phone2 = settings?.phone2 || '۰۲۱-۲۲۲۲۳۳۳۳';
  const mobile = '۰۹۱۲۳۴۵۶۷۸۹';
  const address = settings?.address || 'تهران، سعادت‌آباد، میدان کاج، بلوار سرو غربی، پلاک ۴۲، طبقه اول، واحد ۳';
  const email = settings?.email || 'info@faraz-realestate.ir';
  const economicCode = settings?.economicCode || '۴۱۱۵۸۹۶۳۲۵۱۴';
  const nationalId = settings?.nationalId || '۱۰۳۲۰۱۵۸۹۶۲';

  const copyToClipboard = (text: string, fieldName: string) => {
    navigator.clipboard.writeText(text);
    setCopiedField(fieldName);
    toast.success(`${fieldName} با موفقیت کپی شد`);
    setTimeout(() => setCopiedField(null), 2500);
  };

  return (
    <div className="space-y-6 pb-16 animate-in fade-in" dir="rtl">
      
      {/* Hero Card */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-teal-950 text-white rounded-3xl p-6 sm:p-8 shadow-xl relative overflow-hidden">
        <div className="absolute top-0 left-0 w-80 h-80 bg-teal-500/10 rounded-full blur-3xl pointer-events-none"></div>
        <div className="relative z-10 flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="flex items-center gap-5">
            <div className="w-20 h-20 rounded-3xl bg-gradient-to-tr from-teal-500 to-emerald-400 p-1 shadow-lg flex items-center justify-center shrink-0">
              <div className="w-full h-full bg-slate-900/90 rounded-[22px] flex items-center justify-center font-bold text-3xl text-emerald-400">
                {agencyName.charAt(0)}
              </div>
            </div>
            <div>
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-teal-500/20 text-teal-300 text-xs font-semibold mb-2 border border-teal-500/30">
                <ShieldCheck size={14} /> مشاور املاک دارای پروانه تخصصی و معتبر
              </div>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">{agencyName}</h2>
              <p className="text-slate-300 text-sm mt-1 max-w-xl leading-relaxed">{agencySlogan}</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Link
              to="/settings"
              className="bg-white/10 hover:bg-white/20 text-white px-4 py-2.5 rounded-2xl text-xs font-bold flex items-center gap-2 backdrop-blur-sm transition-all border border-white/10"
            >
              <Edit3 size={16} /> ویرایش مشخصات در تنظیمات
            </Link>
          </div>
        </div>
      </div>

      {/* Grid: Agency Contact Info & Real Estate System Architecture */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Column 1 & 2: Contact Info & Agency Details */}
        <div className="lg:col-span-2 space-y-6">
          
          {/* Contact Details Card */}
          <div className="bg-white rounded-3xl p-6 shadow-sm border border-slate-200 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <h3 className="font-bold text-lg text-slate-800 flex items-center gap-2">
                <PhoneCall size={20} className="text-teal-600" />
                اطلاعات تماس و نشانی آژانس املاک
              </h3>
              <span className="text-xs bg-slate-100 text-slate-600 px-3 py-1 rounded-full font-medium">
                ساعات پاسخگویی: ۹:۰۰ الی ۲۱:۰۰
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              
              {/* Phone 1 */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-teal-100 text-teal-700 flex items-center justify-center">
                    <Phone size={18} />
                  </div>
                  <div>
                    <p className="text-xs text-slate-500 font-medium">تلفن ثابت (خط ۱)</p>
                    <a href={`tel:${phone1}`} className="text-sm font-bold text-slate-800 hover:text-teal-600 transition-colors font-mono">
                      {phone1}
                    </a>
                  </div>
                </div>
                <button
                  onClick={() => copyToClipboard(phone1, 'تلفن ثابت ۱')}
                  className="p-1.5 text-slate-400 hover:text-teal-600 rounded-lg hover:bg-slate-200/50 transition-colors"
                  title="کپی شماره"
                >
                  {copiedField === 'تلفن ثابت ۱' ? <Check size={16} className="text-emerald-600" /> : <Copy size={16} />}
                </button>
              </div>

              {/* Phone 2 */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-teal-100 text-teal-700 flex items-center justify-center">
                    <Phone size={18} />
                  </div>
                  <div>
                    <p className="text-xs text-slate-500 font-medium">تلفن ثابت (خط ۲)</p>
                    <a href={`tel:${phone2}`} className="text-sm font-bold text-slate-800 hover:text-teal-600 transition-colors font-mono">
                      {phone2}
                    </a>
                  </div>
                </div>
                <button
                  onClick={() => copyToClipboard(phone2, 'تلفن ثابت ۲')}
                  className="p-1.5 text-slate-400 hover:text-teal-600 rounded-lg hover:bg-slate-200/50 transition-colors"
                  title="کپی شماره"
                >
                  {copiedField === 'تلفن ثابت ۲' ? <Check size={16} className="text-emerald-600" /> : <Copy size={16} />}
                </button>
              </div>

              {/* Mobile Phone */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                    <Smartphone size={18} />
                  </div>
                  <div>
                    <p className="text-xs text-slate-500 font-medium">تلفن همراه و مدیریت</p>
                    <a href={`tel:${mobile}`} className="text-sm font-bold text-slate-800 hover:text-emerald-600 transition-colors font-mono">
                      {mobile}
                    </a>
                  </div>
                </div>
                <button
                  onClick={() => copyToClipboard(mobile, 'شماره همراه')}
                  className="p-1.5 text-slate-400 hover:text-emerald-600 rounded-lg hover:bg-slate-200/50 transition-colors"
                  title="کپی شماره"
                >
                  {copiedField === 'شماره همراه' ? <Check size={16} className="text-emerald-600" /> : <Copy size={16} />}
                </button>
              </div>

              {/* Email */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center">
                    <Mail size={18} />
                  </div>
                  <div>
                    <p className="text-xs text-slate-500 font-medium">پست الکترونیک (ایمیل)</p>
                    <a href={`mailto:${email}`} className="text-xs font-bold text-slate-800 hover:text-blue-600 transition-colors font-mono">
                      {email}
                    </a>
                  </div>
                </div>
                <button
                  onClick={() => copyToClipboard(email, 'ایمیل')}
                  className="p-1.5 text-slate-400 hover:text-blue-600 rounded-lg hover:bg-slate-200/50 transition-colors"
                  title="کپی ایمیل"
                >
                  {copiedField === 'ایمیل' ? <Check size={16} className="text-emerald-600" /> : <Copy size={16} />}
                </button>
              </div>

            </div>

            {/* Address Box */}
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100 flex items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0 mt-0.5">
                  <MapPin size={18} />
                </div>
                <div>
                  <p className="text-xs text-slate-500 font-medium">نشانی و آدرس دفتر آژانس</p>
                  <p className="text-sm font-bold text-slate-800 mt-1 leading-relaxed">{address}</p>
                </div>
              </div>
              <button
                onClick={() => copyToClipboard(address, 'آدرس آژانس')}
                className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-slate-200/50 transition-colors shrink-0"
                title="کپی آدرس"
              >
                {copiedField === 'آدرس آژانس' ? <Check size={16} className="text-emerald-600" /> : <Copy size={16} />}
              </button>
            </div>

            {/* Messengers & Social Links */}
            <div>
              <p className="text-xs font-bold text-slate-700 mb-3">ارتباط در پیام‌رسان‌ها و شبکه‌های اجتماعی:</p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                
                {/* Bale */}
                <div className="p-3 rounded-2xl bg-emerald-50/70 border border-emerald-200/70 flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center font-bold text-xs">
                    بله
                  </div>
                  <div>
                    <span className="text-[10px] text-emerald-800 font-semibold block">پیام‌رسان بله</span>
                    <span className="text-xs font-mono text-emerald-950 font-bold">{settings?.baleAgencyId || '@AmlakFaraz'}</span>
                  </div>
                </div>

                {/* Rubika */}
                <div className="p-3 rounded-2xl bg-purple-50/70 border border-purple-200/70 flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-purple-600 text-white flex items-center justify-center font-bold text-xs">
                    روبیکا
                  </div>
                  <div>
                    <span className="text-[10px] text-purple-800 font-semibold block">روبیکا</span>
                    <span className="text-xs font-mono text-purple-950 font-bold">{settings?.rubikaAgencyId || '@faraz_estate'}</span>
                  </div>
                </div>

                {/* Telegram */}
                <div className="p-3 rounded-2xl bg-sky-50/70 border border-sky-200/70 flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-sky-600 text-white flex items-center justify-center font-bold text-xs">
                    TG
                  </div>
                  <div>
                    <span className="text-[10px] text-sky-800 font-semibold block">تلگرام</span>
                    <span className="text-xs font-mono text-sky-950 font-bold">{settings?.telegramAgencyId || '@faraz_estate'}</span>
                  </div>
                </div>

                {/* Instagram */}
                <div className="p-3 rounded-2xl bg-rose-50/70 border border-rose-200/70 flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-rose-600 text-white flex items-center justify-center font-bold text-xs">
                    اینستا
                  </div>
                  <div>
                    <span className="text-[10px] text-rose-800 font-semibold block">اینستاگرام</span>
                    <span className="text-xs font-mono text-rose-950 font-bold">{settings?.instagramAgencyId || 'faraz.estate'}</span>
                  </div>
                </div>

              </div>
            </div>

          </div>

          {/* Legal and Business Registration */}
          <div className="bg-white rounded-3xl p-6 shadow-sm border border-slate-200 space-y-4">
            <h3 className="font-bold text-base text-slate-800 flex items-center gap-2">
              <ShieldCheck size={18} className="text-emerald-600" />
              مجوزهای قانونی و اطلاعات ثبتی مشاور املاک
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                <span className="text-slate-500 block">شناسه ملی / صنفی:</span>
                <span className="font-bold text-slate-800 font-mono mt-0.5 block">{nationalId}</span>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                <span className="text-slate-500 block">کد اقتصادی:</span>
                <span className="font-bold text-slate-800 font-mono mt-0.5 block">{economicCode}</span>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                <span className="text-slate-500 block">وضعیت پروانه تخصصی:</span>
                <span className="font-bold text-emerald-600 mt-0.5 block flex items-center gap-1">
                  <CheckCircle2 size={13} /> دارای پروانه درجه یک اتحادیه
                </span>
              </div>
            </div>
          </div>

        </div>

        {/* Column 3: Software System & Technical Architecture */}
        <div className="space-y-6">
          
          {/* Software Info Card */}
          <div className="bg-gradient-to-br from-slate-900 to-slate-800 text-white rounded-3xl p-6 shadow-md space-y-5">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-teal-500/20 border border-teal-500/30 flex items-center justify-center text-teal-400">
                <Sparkles size={24} />
              </div>
              <div>
                <h3 className="font-bold text-base text-white">سامانه هوشمند املاک</h3>
                <span className="text-xs text-teal-300 font-mono">نسخه حرفه‌ای ۳.۲.۰ (آپدیت ۱۴۰۵)</span>
              </div>
            </div>

            <div className="space-y-3 text-xs text-slate-300 leading-relaxed border-t border-slate-800 pt-4">
              <p>
                این سامانه تخصصی با معماری مدرن و رویکرد آفلاین-فرست (Offline-First) طراحی شده است تا تمام اطلاعات آژانس املاک با بالاترین سرعت و امنیت روی دستگاه شما نگهداری شود.
              </p>

              {/* Infinite Capacity Feature */}
              <div className="p-3.5 rounded-2xl bg-teal-950/60 border border-teal-500/30 flex items-start gap-2.5">
                <InfinityIcon size={20} className="text-teal-400 mt-0.5 shrink-0" />
                <div>
                  <span className="font-bold text-teal-200 block text-xs">ظرفیت کاملاً نامحدود و بی‌نهایت (∞)</span>
                  <span className="text-[11px] text-teal-100/80 block mt-0.5 leading-relaxed">
                    امکان ثبت بی‌نهایت ملک، مشتری، متقاضی و قرارداد بدون محدودیت عددی یا حجمی در پایگاه داده محلی Dexie IndexedDB.
                  </span>
                </div>
              </div>

              {/* Key Features List */}
              <div className="space-y-2 pt-2">
                <div className="flex items-center gap-2 text-slate-200">
                  <CheckCircle2 size={14} className="text-emerald-400 shrink-0" />
                  <span>ورود سریع املاک از طریق فایل اکسل (.xlsx)</span>
                </div>
                <div className="flex items-center gap-2 text-slate-200">
                  <CheckCircle2 size={14} className="text-emerald-400 shrink-0" />
                  <span>داشبورد آماری تفکیکی با قابلیت جابه‌جایی کاشی‌ها</span>
                </div>
                <div className="flex items-center gap-2 text-slate-200">
                  <CheckCircle2 size={14} className="text-emerald-400 shrink-0" />
                  <span>تطبیق هوشمند (Smart Matching) ملک و متقاضی</span>
                </div>
                <div className="flex items-center gap-2 text-slate-200">
                  <CheckCircle2 size={14} className="text-emerald-400 shrink-0" />
                  <span>پشتیبان‌گیری خودکار، بازیابی و سطل بازیافت اطلاعات</span>
                </div>
                <div className="flex items-center gap-2 text-slate-200">
                  <CheckCircle2 size={14} className="text-emerald-400 shrink-0" />
                  <span>حسابداری، چک‌های صیادی و گزارشگری سود خالص با Recharts</span>
                </div>
              </div>
            </div>

            {/* Live Database Stats */}
            <div className="bg-slate-800/80 rounded-2xl p-3.5 border border-slate-700/60 space-y-2 text-xs">
              <span className="text-slate-400 font-bold block">وضعیت دیتابیس سامانه:</span>
              <div className="flex justify-between items-center text-slate-300">
                <span>تعداد املاک ثبت شده:</span>
                <span className="font-bold text-sky-400 font-mono">{toPersianDigits(propertiesCount)} واحد (نامحدود)</span>
              </div>
              <div className="flex justify-between items-center text-slate-300">
                <span>تعداد مشتریان:</span>
                <span className="font-bold text-emerald-400 font-mono">{toPersianDigits(customersCount)} نفر (نامحدود)</span>
              </div>
              <div className="flex justify-between items-center text-slate-300">
                <span>تعداد قراردادها:</span>
                <span className="font-bold text-indigo-400 font-mono">{toPersianDigits(contractsCount)} قرارداد</span>
              </div>
            </div>

          </div>

          {/* Technical Support Card */}
          <div className="bg-white rounded-3xl p-6 shadow-sm border border-slate-200 space-y-4">
            <h4 className="font-bold text-slate-800 text-sm flex items-center gap-2">
              <HelpCircle size={18} className="text-sky-600" />
              پشتیبانی فنی نرم‌افزار
            </h4>
            <p className="text-xs text-slate-600 leading-relaxed">
              تیم پشتیبانی فنی نرم‌افزار آماده راهنمایی شما در زمینه نصب، پشتیبان‌گیری، ورود اکسل و گزارش‌گیری است.
            </p>
            <div className="space-y-2 text-xs">
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">پشتیبانی تلفنی:</span>
                <span className="font-bold font-mono text-slate-800">۰۲۱-۸۸۹۹۰۰۱۱</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100">
                <span className="text-slate-500">پشتیبان در پیام‌رسان بله:</span>
                <span className="font-bold font-mono text-teal-600">@SupportFaraz</span>
              </div>
              <div className="flex justify-between py-1.5">
                <span className="text-slate-500">ساعات پاسخگویی:</span>
                <span className="font-bold text-slate-800">شنبه تا چهارشنبه (۹ الی ۱۸)</span>
              </div>
            </div>

            <Link
              to="/help"
              className="w-full bg-slate-100 hover:bg-slate-200 text-slate-700 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors mt-2"
            >
              ارسال تیکت و پیام به پشتیبانی
            </Link>
          </div>

        </div>

      </div>

    </div>
  );
};

export default About;
