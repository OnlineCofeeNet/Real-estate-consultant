import React, { useState, useMemo } from 'react';
import { db, useLiveQuery } from '../db/db';
import { 
  AlertTriangle, 
  Clock, 
  Calendar, 
  CheckCircle2, 
  FileText, 
  CreditCard, 
  ChevronDown, 
  ChevronUp, 
  Phone, 
  Send, 
  ExternalLink, 
  Filter, 
  ArrowRight, 
  Sparkles,
  Building2,
  User,
  XCircle,
  Coins,
  BellRing,
  RotateCcw
} from 'lucide-react';
import { Link } from 'react-router-dom';
import moment from 'moment-jalaali';
import toast from 'react-hot-toast';
import { toPersianDigits, toEnglishDigits, formatCurrency } from '../utils/format';
import type { ChequeRecord, Contract } from '../types';

export const FinancialAlertsWidget: React.FC = () => {
  const cheques = useLiveQuery(() => db.cheques.toArray()) || [];
  const contracts = useLiveQuery(() => db.contracts.toArray()) || [];
  const settings = useLiveQuery(() => db.settings.get(1));

  const [activeTab, setActiveTab] = useState<'all' | 'cheques' | 'contracts'>('all');
  const [filterSeverity, setFilterSeverity] = useState<'all' | 'urgent' | 'upcoming'>('all');
  const [isCollapsed, setIsCollapsed] = useState(false);

  // امروز به تاریخ شمسی
  const todayMoment = useMemo(() => moment().startOf('day'), []);
  const todayJalali = useMemo(() => moment().format('jYYYY/jMM/jDD'), []);

  // ۱. تحلیل و فیلتر چک‌های نیازمند اقدام
  const analyzedCheques = useMemo(() => {
    return cheques
      .filter(c => c.status !== 'collected' && c.status !== 'transferred' && c.status !== 'returned')
      .map(c => {
        let diffDays = -999;
        let isPastDue = false;
        let isToday = false;
        let isWithin7Days = false;
        let isWithin30Days = false;

        if (c.dueDate) {
          const normalized = toEnglishDigits(c.dueDate).trim();
          const dueM = moment(normalized, 'jYYYY/jMM/jDD');
          if (dueM.isValid()) {
            diffDays = dueM.diff(todayMoment, 'days');
            isPastDue = diffDays < 0;
            isToday = diffDays === 0;
            isWithin7Days = diffDays > 0 && diffDays <= 7;
            isWithin30Days = diffDays > 7 && diffDays <= 30;
          }
        }

        const severity: 'danger' | 'warning' | 'info' = 
          isPastDue || isToday ? 'danger' : isWithin7Days ? 'warning' : 'info';

        return {
          ...c,
          diffDays,
          isPastDue,
          isToday,
          isWithin7Days,
          isWithin30Days,
          severity
        };
      })
      .filter(c => c.isPastDue || c.isToday || c.isWithin7Days || c.isWithin30Days)
      .sort((a, b) => a.diffDays - b.diffDays);
  }, [cheques, todayMoment]);

  // ۲. تحلیل و فیلتر قراردادهای منقضی شده یا در آستانه انقضا
  const analyzedContracts = useMemo(() => {
    return contracts
      .filter(c => c.status !== 'cancelled')
      .map(c => {
        let endStr = c.endDate;
        if (!endStr && c.type === 'rent' && c.date) {
          try {
            endStr = moment(toEnglishDigits(c.date), 'jYYYY/jMM/jDD').add(1, 'jYear').format('jYYYY/jMM/jDD');
          } catch {}
        }

        let diffDays = 999;
        let isExpired = false;
        let isExpiringWithin30Days = false;
        let isToday = false;

        if (endStr) {
          const normalized = toEnglishDigits(endStr).trim();
          const endM = moment(normalized, 'jYYYY/jMM/jDD');
          if (endM.isValid()) {
            diffDays = endM.diff(todayMoment, 'days');
            isExpired = diffDays < 0;
            isToday = diffDays === 0;
            isExpiringWithin30Days = diffDays > 0 && diffDays <= 30;
          }
        }

        const severity: 'danger' | 'warning' | 'info' = 
          isExpired || isToday ? 'danger' : isExpiringWithin30Days ? 'warning' : 'info';

        return {
          ...c,
          effectiveEndDate: endStr || 'نامشخص',
          diffDays,
          isExpired,
          isToday,
          isExpiringWithin30Days,
          severity
        };
      })
      .filter(c => c.isExpired || c.isToday || c.isExpiringWithin30Days)
      .sort((a, b) => a.diffDays - b.diffDays);
  }, [contracts, todayMoment]);

  // آمار کلی هشدارها
  const overdueChequesCount = analyzedCheques.filter(c => c.isPastDue || c.isToday).length;
  const upcomingChequesCount = analyzedCheques.filter(c => c.isWithin7Days).length;
  const totalChequeUrgentAmount = analyzedCheques
    .filter(c => c.isPastDue || c.isToday || c.isWithin7Days)
    .reduce((sum, c) => sum + (c.amount || 0), 0);

  const expiredContractsCount = analyzedContracts.filter(c => c.isExpired || c.isToday).length;
  const expiringContractsCount = analyzedContracts.filter(c => c.isExpiringWithin30Days).length;

  const totalUrgentAlerts = overdueChequesCount + upcomingChequesCount + expiredContractsCount + expiringContractsCount;

  // فیلتر موارد بر اساس شدت
  const filteredCheques = analyzedCheques.filter(c => {
    if (filterSeverity === 'urgent') return c.isPastDue || c.isToday;
    if (filterSeverity === 'upcoming') return c.isWithin7Days || c.isWithin30Days;
    return true;
  });

  const filteredContracts = analyzedContracts.filter(c => {
    if (filterSeverity === 'urgent') return c.isExpired || c.isToday;
    if (filterSeverity === 'upcoming') return c.isExpiringWithin30Days;
    return true;
  });

  // ثبت سریع وصول چک
  const handleMarkCollected = async (chequeId: number, chequeNo: string) => {
    try {
      await db.cheques.update(chequeId, { 
        status: 'collected',
        updatedAt: Date.now()
      });
      toast.success(`چک شماره ${chequeNo} با موفقیت به عنوان وصول‌شده ثبت شد`);
    } catch {
      toast.error('خطا در ثبت وضعیت چک');
    }
  };

  // ارسال یادآوری سریع پیامکی یا کپی در کلیپ‌بورد
  const handleSendChequeReminder = (c: any) => {
    const agencyName = settings?.agencyName || 'مشاورین املاک';
    const text = `مشتری گرامی ${c.issuerName}، با سلام و احترام.\nیادآوری می‌شود چک صیادی به شماره ${c.sayadNumber || c.chequeNumber} به مبلغ ${formatCurrency(c.amount)} عهده ${c.bankName} موعد ${c.dueDate} می‌باشد.\nخواهشمند است تمهیدات لازم جهت وصول آن را مبذول فرمایید.\nبا احترام، ${agencyName}`;
    
    if (navigator.clipboard) {
      navigator.clipboard.writeText(text);
      toast.success('متن یادآوری چک در حافظه کپی شد و آماده ارسال است');
    } else {
      toast.success('یادآوری چک آماده است');
    }
  };

  const handleSendContractReminder = (c: any) => {
    const agencyName = settings?.agencyName || 'مشاورین املاک';
    const partyName = c.party2?.fullName || 'مستأجر گرامی';
    const text = `جناب آقای/سرکار خانم ${partyName} با سلام.\nبه اطلاع می‌رساند موعد قرارداد اجاره شماره ${c.contractNumber} مربوط به ملک واقع در «${c.propertyAddress || 'نشانی ثبت‌شده'}» در تاریخ ${c.effectiveEndDate} به پایان می‌رسد.\nلطفاً جهت تعیین تکلیف تمدید یا تخلیه، با دفتر املاک تماس حاصل فرمایید.\nتلفن تماس: ${settings?.phone1 || ''}\n${agencyName}`;
    
    if (navigator.clipboard) {
      navigator.clipboard.writeText(text);
      toast.success('متن یادآوری تمدید قرارداد در حافظه کپی شد');
    } else {
      toast.success('متن آماده ارسال است');
    }
  };

  if (totalUrgentAlerts === 0) {
    return (
      <div className="bg-emerald-50/80 border border-emerald-200 rounded-2xl p-4 flex items-center justify-between text-xs text-emerald-900 shadow-2xs">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-emerald-600 text-white rounded-xl shadow-xs">
            <CheckCircle2 size={18} />
          </div>
          <div>
            <h4 className="font-bold text-sm text-emerald-950">وضعیت مالی و سررسید قراردادها در وضعیت ایده‌آل است</h4>
            <p className="text-[11px] text-emerald-800/80 mt-0.5">
              هیچ چک وصول‌نشده معوقه‌ای وجود ندارد و تمام قراردادهای ثبت‌شده دارای اعتبار زمانی می‌باشند.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to="/accounting?tab=cheques"
            className="px-3 py-1.5 bg-white border border-emerald-300 hover:bg-emerald-100 text-emerald-800 rounded-xl font-bold transition-all text-xs"
          >
            دفتر چک‌ها
          </Link>
          <Link
            to="/contracts"
            className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold transition-all text-xs shadow-xs"
          >
            فهرست قراردادها
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white rounded-2xl border-2 border-amber-300 shadow-sm overflow-hidden transition-all animate-in fade-in" dir="rtl">
      
      {/* Header Bar */}
      <div className="p-4 sm:p-5 bg-gradient-to-l from-amber-500/10 via-rose-500/10 to-transparent border-b border-amber-200 flex flex-col md:flex-row items-start md:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-amber-500 text-white rounded-xl shadow-xs animate-pulse">
            <BellRing size={22} />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-black text-base sm:text-lg text-slate-800">
                مرکز هشدارهای مالی و انقضای قراردادها
              </h3>
              <span className="text-xs bg-rose-600 text-white font-bold px-2.5 py-0.5 rounded-full shadow-xs animate-bounce">
                {toPersianDigits(totalUrgentAlerts)} مورد نیازمند بررسی
              </span>
            </div>
            <p className="text-xs text-slate-600 mt-0.5">
              هشدار فوری چک‌های سررسید گذشته/وصول‌نشده و قراردادهای نیازمند تمدید یا تخلیه جهت اقدام مشاوران
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-end md:self-center">
          {/* Quick Metrics Tally */}
          <div className="hidden lg:flex items-center gap-2 text-xs bg-white px-3 py-1.5 rounded-xl border border-amber-200 text-slate-700 shadow-2xs">
            <Coins size={14} className="text-amber-600" />
            <span>مجموع چک‌های در شرف وصول:</span>
            <span className="font-bold font-mono text-rose-700">{formatCurrency(totalChequeUrgentAmount)}</span>
          </div>

          <button
            type="button"
            onClick={() => setIsCollapsed(!isCollapsed)}
            className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 transition-colors cursor-pointer"
            title={isCollapsed ? 'گسترش بخش هشدارها' : 'جمع کردن بخش هشدارها'}
          >
            {isCollapsed ? <ChevronDown size={18} /> : <ChevronUp size={18} />}
          </button>
        </div>
      </div>

      {!isCollapsed && (
        <div className="p-4 sm:p-5 space-y-4">
          
          {/* Tabs & Severity Filters */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
            {/* Category Tabs */}
            <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-xl text-xs">
              <button
                type="button"
                onClick={() => setActiveTab('all')}
                className={`px-3 py-1.5 rounded-lg font-bold transition-all ${
                  activeTab === 'all' 
                    ? 'bg-white text-slate-900 shadow-xs' 
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                همه هشدارها ({toPersianDigits(totalUrgentAlerts)})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('cheques')}
                className={`px-3 py-1.5 rounded-lg font-bold transition-all flex items-center gap-1.5 ${
                  activeTab === 'cheques' 
                    ? 'bg-amber-600 text-white shadow-xs' 
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <CreditCard size={14} />
                <span>چک‌های وصول‌نشده ({toPersianDigits(analyzedCheques.length)})</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('contracts')}
                className={`px-3 py-1.5 rounded-lg font-bold transition-all flex items-center gap-1.5 ${
                  activeTab === 'contracts' 
                    ? 'bg-blue-600 text-white shadow-xs' 
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FileText size={14} />
                <span>انقضای قراردادها ({toPersianDigits(analyzedContracts.length)})</span>
              </button>
            </div>

            {/* Urgency Filter */}
            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-slate-400 text-[11px] hidden sm:inline">فیلتر شدت:</span>
              <button
                type="button"
                onClick={() => setFilterSeverity('all')}
                className={`px-2.5 py-1 rounded-lg font-medium transition-colors ${
                  filterSeverity === 'all' ? 'bg-slate-900 text-white font-bold' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                همه
              </button>
              <button
                type="button"
                onClick={() => setFilterSeverity('urgent')}
                className={`px-2.5 py-1 rounded-lg font-medium transition-colors ${
                  filterSeverity === 'urgent' ? 'bg-rose-600 text-white font-bold' : 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                }`}
              >
                فوری و معوقه ({toPersianDigits(overdueChequesCount + expiredContractsCount)})
              </button>
              <button
                type="button"
                onClick={() => setFilterSeverity('upcoming')}
                className={`px-2.5 py-1 rounded-lg font-medium transition-colors ${
                  filterSeverity === 'upcoming' ? 'bg-amber-600 text-white font-bold' : 'bg-amber-50 text-amber-700 hover:bg-amber-100'
                }`}
              >
                نزدیک به موعد ({toPersianDigits(upcomingChequesCount + expiringContractsCount)})
              </button>
            </div>
          </div>

          {/* Cards Display Grid */}
          <div className="space-y-4">
            
            {/* ۱. نمایش چک‌های وصول‌نشده */}
            {(activeTab === 'all' || activeTab === 'cheques') && filteredCheques.length > 0 && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-500"></span>
                    چک‌های صیادی معوق و در جریان وصول ({toPersianDigits(filteredCheques.length)} فقره)
                  </h4>
                  <Link
                    to="/accounting?tab=cheques"
                    className="text-[11px] text-amber-800 hover:underline font-bold flex items-center gap-1"
                  >
                    <span>مدیریت کامل چک‌ها در حسابداری</span>
                    <ArrowRight size={12} className="rotate-180" />
                  </Link>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {filteredCheques.map(c => {
                    const isDanger = c.isPastDue || c.isToday;
                    return (
                      <div
                        key={c.id}
                        className={`p-3.5 rounded-2xl border transition-all flex flex-col justify-between ${
                          isDanger 
                            ? 'bg-rose-50/60 border-rose-200 hover:border-rose-400' 
                            : 'bg-amber-50/60 border-amber-200 hover:border-amber-400'
                        }`}
                      >
                        <div>
                          {/* Card Header */}
                          <div className="flex items-start justify-between gap-2 border-b border-black/5 pb-2">
                            <div>
                              <div className="flex items-center gap-1.5">
                                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                                  isDanger ? 'bg-rose-600 text-white' : 'bg-amber-500 text-white'
                                }`}>
                                  {c.isPastDue ? `سررسید گذشته (${toPersianDigits(Math.abs(c.diffDays))} روز تاخیر)` : c.isToday ? 'سررسید امروز' : `سررسید در ${toPersianDigits(c.diffDays)} روز آینده`}
                                </span>
                                <span className="text-[10px] bg-white border border-slate-200 text-slate-700 px-1.5 py-0.5 rounded font-bold">
                                  {c.type === 'receivable' ? 'دریافتی' : 'پرداختی'}
                                </span>
                              </div>
                              <h5 className="font-bold text-sm text-slate-800 mt-1">
                                صادرکننده: {c.issuerName || 'نامشخص'}
                              </h5>
                            </div>
                            <div className="text-left font-mono text-sm font-black text-rose-700">
                              {formatCurrency(c.amount)}
                            </div>
                          </div>

                          {/* Card Details */}
                          <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-600 py-2.5">
                            <div>
                              <span className="text-slate-400 block text-[10px]">بانک و شعبه:</span>
                              <span className="font-bold text-slate-800">{c.bankName} {c.bankBranch || ''}</span>
                            </div>
                            <div>
                              <span className="text-slate-400 block text-[10px]">تاریخ سررسید:</span>
                              <span className="font-bold font-mono text-slate-900">{toPersianDigits(c.dueDate)}</span>
                            </div>
                            <div className="col-span-2">
                              <span className="text-slate-400 block text-[10px]">شناسه صیادی:</span>
                              <span className="font-mono font-bold text-slate-800 text-[10px]">{toPersianDigits(c.sayadNumber || c.chequeNumber || '---')}</span>
                            </div>
                          </div>
                        </div>

                        {/* Card Actions */}
                        <div className="pt-2 border-t border-black/5 flex items-center justify-between gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleMarkCollected(c.id!, c.chequeNumber)}
                            className="flex-1 py-1.5 px-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 transition-colors shadow-2xs cursor-pointer"
                            title="ثبت به عنوان وصول‌شده"
                          >
                            <CheckCircle2 size={13} />
                            <span>ثبت وصول</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSendChequeReminder(c)}
                            className="py-1.5 px-2.5 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 rounded-xl text-[11px] font-bold flex items-center gap-1 transition-colors"
                            title="کپی متن یادآوری جهت ارسال به صادرکننده"
                          >
                            <Send size={12} className="text-blue-600" />
                            <span>یادآوری</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* ۲. نمایش قراردادهای منقضی شده یا در آستانه انقضا */}
            {(activeTab === 'all' || activeTab === 'contracts') && filteredContracts.length > 0 && (
              <div className="space-y-2.5 pt-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-blue-500"></span>
                    قراردادهای منقضی یا نیازمند تمدید ({toPersianDigits(filteredContracts.length)} قرارداد)
                  </h4>
                  <Link
                    to="/contracts"
                    className="text-[11px] text-blue-800 hover:underline font-bold flex items-center gap-1"
                  >
                    <span>فهرست کامل قراردادها</span>
                    <ArrowRight size={12} className="rotate-180" />
                  </Link>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {filteredContracts.map(c => {
                    const isDanger = c.isExpired || c.isToday;
                    return (
                      <div
                        key={c.id}
                        className={`p-3.5 rounded-2xl border transition-all flex flex-col justify-between ${
                          isDanger 
                            ? 'bg-rose-50/60 border-rose-200 hover:border-rose-400' 
                            : 'bg-blue-50/60 border-blue-200 hover:border-blue-400'
                        }`}
                      >
                        <div>
                          {/* Card Header */}
                          <div className="flex items-start justify-between gap-2 border-b border-black/5 pb-2">
                            <div>
                              <div className="flex items-center gap-1.5">
                                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                                  isDanger ? 'bg-rose-600 text-white' : 'bg-blue-600 text-white'
                                }`}>
                                  {c.isExpired ? `منقضی شده (${toPersianDigits(Math.abs(c.diffDays))} روز گذشته)` : c.isToday ? 'انقضا: امروز' : `انقضا تا ${toPersianDigits(c.diffDays)} روز آینده`}
                                </span>
                                <span className="text-[10px] bg-white border border-slate-200 text-slate-700 px-1.5 py-0.5 rounded font-bold">
                                  {c.type === 'rent' ? 'رهن و اجاره' : 'مبایعه‌نامه'}
                                </span>
                              </div>
                              <h5 className="font-bold text-sm text-slate-800 mt-1">
                                شماره: {c.contractNumber || '---'}
                              </h5>
                            </div>
                            <span className="text-[10px] font-mono text-slate-500">
                              پایان: {toPersianDigits(c.effectiveEndDate)}
                            </span>
                          </div>

                          {/* Parties & Property */}
                          <div className="space-y-1.5 py-2.5 text-[11px] text-slate-700">
                            <div className="flex items-center justify-between">
                              <span className="text-slate-400">مستأجر / متقاضی:</span>
                              <span className="font-bold">{c.party2?.fullName || 'نامشخص'}</span>
                            </div>
                            <div className="flex items-center justify-between">
                              <span className="text-slate-400">موجر / مالک:</span>
                              <span className="font-bold">{c.party1?.fullName || 'نامشخص'}</span>
                            </div>
                            {c.propertyAddress && (
                              <div className="truncate text-slate-500 text-[10px] pt-1 border-t border-black/5">
                                📍 {c.propertyAddress}
                              </div>
                            )}
                            {c.type === 'rent' && (
                              <div className="flex items-center justify-between font-mono text-[10px] text-slate-600 pt-1">
                                <span>ودیعه: {formatCurrency(c.price)}</span>
                                <span>اجاره: {formatCurrency(c.rent)}</span>
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Card Actions */}
                        <div className="pt-2 border-t border-black/5 flex items-center justify-between gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleSendContractReminder(c)}
                            className="flex-1 py-1.5 px-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-[11px] font-bold flex items-center justify-center gap-1 transition-colors shadow-2xs cursor-pointer"
                            title="کپی پیام آماده تمدید موعد قرارداد"
                          >
                            <Send size={12} />
                            <span>پیام تمدید قرارداد</span>
                          </button>
                          
                          {c.party2?.phone && (
                            <a
                              href={`tel:${c.party2.phone}`}
                              className="p-1.5 bg-white hover:bg-slate-50 border border-slate-200 text-emerald-700 rounded-xl transition-colors"
                              title={`تماس با مستأجر (${c.party2.phone})`}
                            >
                              <Phone size={14} />
                            </a>
                          )}

                          <Link
                            to="/contracts"
                            className="p-1.5 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 rounded-xl transition-colors"
                            title="مشاهده در صفحه قراردادها"
                          >
                            <ExternalLink size={14} />
                          </Link>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Empty filter message */}
            {((activeTab === 'cheques' && filteredCheques.length === 0) || 
              (activeTab === 'contracts' && filteredContracts.length === 0) || 
              (activeTab === 'all' && filteredCheques.length === 0 && filteredContracts.length === 0)) && (
              <div className="p-8 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200 text-slate-400 text-xs">
                موردی با شرایط فیلتر انتخاب‌شده یافت نشد.
              </div>
            )}

          </div>

        </div>
      )}

    </div>
  );
};
