import React, { useState, useMemo } from 'react';
import { db, useLiveQuery } from '../db/db';
import { 
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, 
  PieChart, Pie, Cell, Legend, AreaChart, Area, LineChart, Line 
} from 'recharts';
import { 
  FileSpreadsheet, 
  Printer, 
  Calendar, 
  Building2, 
  TrendingUp, 
  DollarSign, 
  FileText, 
  Coins, 
  Percent, 
  Home, 
  Briefcase, 
  Filter, 
  RotateCcw,
  Sparkles,
  ArrowUpRight,
  PieChart as PieIcon,
  BarChart3,
  Layers,
  ArrowRight
} from 'lucide-react';
import * as XLSX from 'xlsx';
import moment from 'moment-jalaali';
import toast from 'react-hot-toast';
import { toPersianDigits, toEnglishDigits, formatCurrency } from '../utils/format';
import type { Contract, PropertyListing } from '../types';
import { useSubmitLock } from '../hooks/useSubmitLock';

const JALALI_MONTHS = [
  'فروردین', 'اردیبهشت', 'خرداد', 
  'تیر', 'مرداد', 'شهریور', 
  'مهر', 'آبان', 'آذر', 
  'دی', 'بهمن', 'اسفند'
];

const COLORS = {
  sale: '#2563eb',       // Blue
  mortgage: '#9333ea',   // Purple
  rent: '#059669',       // Emerald
  commission: '#d97706', // Amber
  other: '#64748b'       // Slate
};

const PIE_COLORS = ['#2563eb', '#9333ea', '#059669', '#d97706', '#ec4899', '#06b6d4'];

export default function Reports() {
  const contracts = useLiveQuery(() => db.contracts.toArray()) || [];
  const properties = useLiveQuery(() => db.properties.toArray()) || [];
  const settings = useLiveQuery(() => db.settings.get(1));
  const { isLocked, runWithLock } = useSubmitLock();

  // Current Jalali Year
  const currentJalaliYear = parseInt(moment().format('jYYYY'), 10) || 1404;

  // View Mode: monthly, yearly, quarterly
  const [viewMode, setViewMode] = useState<'monthly' | 'yearly' | 'quarterly'>('monthly');
  const [selectedYear, setSelectedYear] = useState<number>(currentJalaliYear);
  const [propertyTypeFilter, setPropertyTypeFilter] = useState<string>('all');

  // Find all available years from contracts data
  const availableYears = useMemo(() => {
    const yearsSet = new Set<number>();
    yearsSet.add(currentJalaliYear);
    yearsSet.add(currentJalaliYear - 1);
    yearsSet.add(currentJalaliYear - 2);

    contracts.forEach(c => {
      if (c.date) {
        try {
          const y = parseInt(toEnglishDigits(c.date).split('/')[0], 10);
          if (!isNaN(y) && y > 1380 && y < 1450) {
            yearsSet.add(y);
          }
        } catch {}
      }
    });

    return Array.from(yearsSet).sort((a, b) => b - a);
  }, [contracts, currentJalaliYear]);

  // Filtered contracts according to property type
  const baseFilteredContracts = useMemo(() => {
    return contracts.filter(c => {
      if (c.status === 'cancelled') return false;
      if (propertyTypeFilter !== 'all' && c.propertyType && c.propertyType !== propertyTypeFilter) {
        return false;
      }
      return true;
    });
  }, [contracts, propertyTypeFilter]);

  // Categorize contract: sale, full mortgage, rent
  const getDealCategory = (c: Contract): 'sale' | 'mortgage' | 'rent' => {
    if (c.type === 'sale') return 'sale';
    if (c.type === 'rent') {
      if (!c.rent || c.rent === 0) return 'mortgage';
      return 'rent';
    }
    return 'sale';
  };

  // 1. Monthly Breakdown Data
  const monthlyData = useMemo(() => {
    return JALALI_MONTHS.map((monthName, index) => {
      const monthNum = index + 1;
      const monthStr = monthNum < 10 ? `0${monthNum}` : `${monthNum}`;

      const matched = baseFilteredContracts.filter(c => {
        if (!c.date) return false;
        const parts = toEnglishDigits(c.date).split('/');
        if (parts.length < 2) return false;
        const y = parseInt(parts[0], 10);
        const m = parseInt(parts[1], 10);
        return y === selectedYear && m === monthNum;
      });

      let saleCount = 0;
      let saleTotal = 0;
      let mortgageCount = 0;
      let mortgageTotal = 0;
      let rentCount = 0;
      let rentDepositTotal = 0;
      let rentMonthlyTotal = 0;
      let totalCommission = 0;

      matched.forEach(c => {
        const cat = getDealCategory(c);
        totalCommission += c.commission || 0;

        if (cat === 'sale') {
          saleCount++;
          saleTotal += c.price || 0;
        } else if (cat === 'mortgage') {
          mortgageCount++;
          mortgageTotal += c.price || 0;
        } else {
          rentCount++;
          rentDepositTotal += c.price || 0;
          rentMonthlyTotal += c.rent || 0;
        }
      });

      const totalDeals = saleCount + mortgageCount + rentCount;
      const totalVolume = saleTotal + mortgageTotal + rentDepositTotal;

      return {
        key: `month_${monthNum}`,
        name: monthName,
        monthNum,
        totalDeals,
        saleCount,
        saleTotal,
        mortgageCount,
        mortgageTotal,
        rentCount,
        rentDepositTotal,
        rentMonthlyTotal,
        totalCommission,
        totalVolume
      };
    });
  }, [baseFilteredContracts, selectedYear]);

  // 2. Yearly Breakdown Data (comparing last 5 years)
  const yearlyData = useMemo(() => {
    return availableYears.map(year => {
      const matched = baseFilteredContracts.filter(c => {
        if (!c.date) return false;
        const y = parseInt(toEnglishDigits(c.date).split('/')[0], 10);
        return y === year;
      });

      let saleCount = 0;
      let saleTotal = 0;
      let mortgageCount = 0;
      let mortgageTotal = 0;
      let rentCount = 0;
      let rentDepositTotal = 0;
      let rentMonthlyTotal = 0;
      let totalCommission = 0;

      matched.forEach(c => {
        const cat = getDealCategory(c);
        totalCommission += c.commission || 0;

        if (cat === 'sale') {
          saleCount++;
          saleTotal += c.price || 0;
        } else if (cat === 'mortgage') {
          mortgageCount++;
          mortgageTotal += c.price || 0;
        } else {
          rentCount++;
          rentDepositTotal += c.price || 0;
          rentMonthlyTotal += c.rent || 0;
        }
      });

      const totalDeals = saleCount + mortgageCount + rentCount;
      const totalVolume = saleTotal + mortgageTotal + rentDepositTotal;

      return {
        key: `year_${year}`,
        name: `سال ${toPersianDigits(year)}`,
        year,
        totalDeals,
        saleCount,
        saleTotal,
        mortgageCount,
        mortgageTotal,
        rentCount,
        rentDepositTotal,
        rentMonthlyTotal,
        totalCommission,
        totalVolume
      };
    }).reverse();
  }, [baseFilteredContracts, availableYears]);

  // 3. Quarterly Breakdown Data
  const quarterlyData = useMemo(() => {
    const quarters = [
      { name: 'فصل بهار', months: [1, 2, 3] },
      { name: 'فصل تابستان', months: [4, 5, 6] },
      { name: 'فصل پاییز', months: [7, 8, 9] },
      { name: 'فصل زمستان', months: [10, 11, 12] },
    ];

    return quarters.map((q, idx) => {
      const matched = baseFilteredContracts.filter(c => {
        if (!c.date) return false;
        const parts = toEnglishDigits(c.date).split('/');
        if (parts.length < 2) return false;
        const y = parseInt(parts[0], 10);
        const m = parseInt(parts[1], 10);
        return y === selectedYear && q.months.includes(m);
      });

      let saleCount = 0;
      let saleTotal = 0;
      let mortgageCount = 0;
      let mortgageTotal = 0;
      let rentCount = 0;
      let rentDepositTotal = 0;
      let rentMonthlyTotal = 0;
      let totalCommission = 0;

      matched.forEach(c => {
        const cat = getDealCategory(c);
        totalCommission += c.commission || 0;

        if (cat === 'sale') {
          saleCount++;
          saleTotal += c.price || 0;
        } else if (cat === 'mortgage') {
          mortgageCount++;
          mortgageTotal += c.price || 0;
        } else {
          rentCount++;
          rentDepositTotal += c.price || 0;
          rentMonthlyTotal += c.rent || 0;
        }
      });

      return {
        key: `q_${idx + 1}`,
        name: q.name,
        totalDeals: saleCount + mortgageCount + rentCount,
        saleCount,
        saleTotal,
        mortgageCount,
        mortgageTotal,
        rentCount,
        rentDepositTotal,
        rentMonthlyTotal,
        totalCommission,
        totalVolume: saleTotal + mortgageTotal + rentDepositTotal
      };
    });
  }, [baseFilteredContracts, selectedYear]);

  // Active dataset for charts & tables based on viewMode
  const activeDataset = useMemo(() => {
    if (viewMode === 'yearly') return yearlyData;
    if (viewMode === 'quarterly') return quarterlyData;
    return monthlyData;
  }, [viewMode, monthlyData, yearlyData, quarterlyData]);

  // Overall totals for the active selection
  const totals = useMemo(() => {
    return activeDataset.reduce((acc, row) => ({
      totalDeals: acc.totalDeals + row.totalDeals,
      saleCount: acc.saleCount + row.saleCount,
      saleTotal: acc.saleTotal + row.saleTotal,
      mortgageCount: acc.mortgageCount + row.mortgageCount,
      mortgageTotal: acc.mortgageTotal + row.mortgageTotal,
      rentCount: acc.rentCount + row.rentCount,
      rentDepositTotal: acc.rentDepositTotal + row.rentDepositTotal,
      rentMonthlyTotal: acc.rentMonthlyTotal + row.rentMonthlyTotal,
      totalCommission: acc.totalCommission + row.totalCommission,
      totalVolume: acc.totalVolume + row.totalVolume
    }), {
      totalDeals: 0,
      saleCount: 0,
      saleTotal: 0,
      mortgageCount: 0,
      mortgageTotal: 0,
      rentCount: 0,
      rentDepositTotal: 0,
      rentMonthlyTotal: 0,
      totalCommission: 0,
      totalVolume: 0
    });
  }, [activeDataset]);

  // Donut Pie Data for deal types distribution
  const pieDealData = useMemo(() => {
    return [
      { name: 'فروش', value: totals.saleCount, color: COLORS.sale },
      { name: 'رهن کامل', value: totals.mortgageCount, color: COLORS.mortgage },
      { name: 'رهن و اجاره', value: totals.rentCount, color: COLORS.rent }
    ].filter(item => item.value > 0);
  }, [totals]);

  // Property type distribution
  const propertyTypeDistribution = useMemo(() => {
    const counts: Record<string, number> = {};
    baseFilteredContracts.forEach(c => {
      const type = c.propertyType || 'آپارتمان';
      counts[type] = (counts[type] || 0) + 1;
    });
    return Object.entries(counts).map(([name, count], index) => ({
      name,
      count,
      color: PIE_COLORS[index % PIE_COLORS.length]
    })).sort((a, b) => b.count - a.count);
  }, [baseFilteredContracts]);

  // خروجی اکسل گزارش آماری
  const exportToExcel = () => runWithLock('export-excel', async () => {
    try {
      const agencyName = settings?.agencyName || 'مشاورین املاک';
      const periodLabel = viewMode === 'yearly' 
        ? 'گزارش سالانه' 
        : viewMode === 'quarterly' 
          ? `گزارش فصلی سال ${selectedYear}` 
          : `گزارش ماهانه سال ${selectedYear}`;

      const rows = activeDataset.map(row => ({
        'دوره زمانی': row.name,
        'کل معاملات': row.totalDeals,
        'تعداد فروش': row.saleCount,
        'ارزش معاملات فروش (تومان)': row.saleTotal,
        'تعداد رهن کامل': row.mortgageCount,
        'مجموع ودیعه رهن (تومان)': row.mortgageTotal,
        'تعداد رهن و اجاره': row.rentCount,
        'مجموع اجاره ماهانه (تومان)': row.rentMonthlyTotal,
        'مجموع حق کمیسیون (تومان)': row.totalCommission,
        'گردش مالی کل (تومان)': row.totalVolume
      }));

      // سطر جمع کل
      rows.push({
        'دوره زمانی': 'جمع کل دوره',
        'کل معاملات': totals.totalDeals,
        'تعداد فروش': totals.saleCount,
        'ارزش معاملات فروش (تومان)': totals.saleTotal,
        'تعداد رهن کامل': totals.mortgageCount,
        'مجموع ودیعه رهن (تومان)': totals.mortgageTotal,
        'تعداد رهن و اجاره': totals.rentCount,
        'مجموع اجاره ماهانه (تومان)': totals.rentMonthlyTotal,
        'مجموع حق کمیسیون (تومان)': totals.totalCommission,
        'گردش مالی کل (تومان)': totals.totalVolume
      });

      const ws = XLSX.utils.json_to_sheet(rows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'آمار تفکیکی املاک');

      const fileName = `Gozaresh-Moamelat-${selectedYear}-${viewMode}.xlsx`;
      XLSX.writeFile(wb, fileName);
      toast.success('فایل اکسل گزارش آماری با موفقیت ایجاد و دانلود شد');
    } catch (err: any) {
      toast.error('خطا در صدور فایل اکسل: ' + err.message);
    }
  });

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-6 pb-20 max-w-7xl mx-auto animate-in fade-in" dir="rtl">
      
      {/* Top Header & Filters Bar */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="p-2.5 rounded-xl bg-rose-100 text-rose-700 shadow-xs">
              <BarChart3 size={24} />
            </span>
            <div>
              <h1 className="text-xl font-black text-slate-800">
                مرکز گزارش‌گیری و تحلیل آماری معاملات املاک
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                آمار تفکیکی فروش، رهن کامل و اجاره همراه با نمودارهای روند، حجم مالی و حق کمیسیون
              </p>
            </div>
          </div>
        </div>

        {/* Action Buttons: Excel Export & Print */}
        <div className="flex items-center gap-2 self-end md:self-center">
          <button
            type="button"
            disabled={isLocked('export-excel')}
            onClick={exportToExcel}
            className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            title="دانلود فایل اکسل آمار تفکیکی"
          >
            <FileSpreadsheet size={15} />
            <span>خروجی اکسل</span>
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="px-3.5 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-xl text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer"
            title="چاپ کارنامه آماری"
          >
            <Printer size={15} />
            <span>چاپ گزارش</span>
          </button>
        </div>
      </div>

      {/* Filter Controls Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        
        {/* Period Selector Tabs */}
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl text-xs">
          <button
            type="button"
            onClick={() => setViewMode('monthly')}
            className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${
              viewMode === 'monthly' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            تفکیک ماهانه (۱۲ ماه)
          </button>
          <button
            type="button"
            onClick={() => setViewMode('quarterly')}
            className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${
              viewMode === 'quarterly' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            تفکیک فصلی (۴ فصل)
          </button>
          <button
            type="button"
            onClick={() => setViewMode('yearly')}
            className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${
              viewMode === 'yearly' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            مقایسه سالانه
          </button>
        </div>

        {/* Filters: Year & Property Type */}
        <div className="flex items-center gap-2">
          {viewMode !== 'yearly' && (
            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-slate-500 font-medium">سال مالی:</span>
              <select
                value={selectedYear}
                onChange={e => setSelectedYear(Number(e.target.value))}
                className="bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-rose-500 font-mono"
              >
                {availableYears.map(y => (
                  <option key={y} value={y}>سال {toPersianDigits(y)}</option>
                ))}
              </select>
            </div>
          )}

          <div className="flex items-center gap-1.5 text-xs">
            <span className="text-slate-500 font-medium">نوع ملک:</span>
            <select
              value={propertyTypeFilter}
              onChange={e => setPropertyTypeFilter(e.target.value)}
              className="bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-rose-500"
            >
              <option value="all">همه انواع ملک</option>
              <option value="apartment">آپارتمان مسکونی</option>
              <option value="villa">ویلایی</option>
              <option value="commercial">تجاری و مغازه</option>
              <option value="office">اداری</option>
              <option value="land">زمین و کلنگی</option>
            </select>
          </div>
        </div>

      </div>

      {/* KPI Overview Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
        
        {/* Total Deals */}
        <div className="bg-white p-4.5 rounded-2xl border border-slate-200 shadow-2xs space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>کل معاملات قطعی</span>
            <span className="p-1.5 bg-slate-100 rounded-lg text-slate-700">
              <FileText size={16} />
            </span>
          </div>
          <div className="text-2xl font-black text-slate-900 font-mono">
            {toPersianDigits(totals.totalDeals)}
          </div>
          <div className="text-[11px] text-slate-400 truncate">
            گردش کل: {formatCurrency(totals.totalVolume)}
          </div>
        </div>

        {/* Sale Deals */}
        <div className="bg-white p-4.5 rounded-2xl border border-blue-200 shadow-2xs space-y-1">
          <div className="flex items-center justify-between text-xs text-blue-700 font-bold">
            <span>معاملات فروش</span>
            <span className="p-1.5 bg-blue-100 rounded-lg text-blue-700">
              <Home size={16} />
            </span>
          </div>
          <div className="text-2xl font-black text-blue-700 font-mono">
            {toPersianDigits(totals.saleCount)}
          </div>
          <div className="text-[11px] text-blue-900/80 font-medium truncate">
            ارزش: {formatCurrency(totals.saleTotal)}
          </div>
        </div>

        {/* Full Mortgage Deals */}
        <div className="bg-white p-4.5 rounded-2xl border border-purple-200 shadow-2xs space-y-1">
          <div className="flex items-center justify-between text-xs text-purple-700 font-bold">
            <span>رهن کامل</span>
            <span className="p-1.5 bg-purple-100 rounded-lg text-purple-700">
              <Coins size={16} />
            </span>
          </div>
          <div className="text-2xl font-black text-purple-700 font-mono">
            {toPersianDigits(totals.mortgageCount)}
          </div>
          <div className="text-[11px] text-purple-900/80 font-medium truncate">
            ودیعه: {formatCurrency(totals.mortgageTotal)}
          </div>
        </div>

        {/* Rent Deals */}
        <div className="bg-white p-4.5 rounded-2xl border border-emerald-200 shadow-2xs space-y-1">
          <div className="flex items-center justify-between text-xs text-emerald-700 font-bold">
            <span>رهن و اجاره</span>
            <span className="p-1.5 bg-emerald-100 rounded-lg text-emerald-700">
              <Building2 size={16} />
            </span>
          </div>
          <div className="text-2xl font-black text-emerald-700 font-mono">
            {toPersianDigits(totals.rentCount)}
          </div>
          <div className="text-[11px] text-emerald-900/80 font-medium truncate">
            اجاره ماهانه: {formatCurrency(totals.rentMonthlyTotal)}
          </div>
        </div>

        {/* Commission */}
        <div className="bg-white p-4.5 rounded-2xl border border-amber-200 shadow-2xs space-y-1">
          <div className="flex items-center justify-between text-xs text-amber-700 font-bold">
            <span>حق کمیسیون کل</span>
            <span className="p-1.5 bg-amber-100 rounded-lg text-amber-700">
              <TrendingUp size={16} />
            </span>
          </div>
          <div className="text-xl font-black text-amber-700 font-mono truncate">
            {formatCurrency(totals.totalCommission)}
          </div>
          <div className="text-[11px] text-amber-900/80 font-medium">
            درآمد حاصل از قراردادها
          </div>
        </div>

      </div>

      {/* Main Charts Section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        
        {/* Chart 1: Bar Chart of Transactions Breakdown (2 Columns Wide) */}
        <div className="lg:col-span-2 bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-bold text-sm text-slate-800 flex items-center gap-2">
                <BarChart3 size={18} className="text-rose-600" />
                مقایسه تعداد معاملات تفکیکی (فروش، رهن کامل، اجاره)
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                تعداد قراردادهای منعقده در هر دوره زمانی
              </p>
            </div>
          </div>

          <div className="h-72 w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={activeDataset} margin={{ top: 10, right: 10, left: -20, bottom: 20 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} interval={0} angle={-25} textAnchor="end" />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                <Tooltip 
                  formatter={(val: any) => [toPersianDigits(val), '']}
                  labelStyle={{ textAlign: 'right', fontWeight: 'bold' }}
                  contentStyle={{ direction: 'rtl', borderRadius: '12px', border: '1px solid #e2e8f0', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }}
                />
                <Legend 
                  verticalAlign="top" 
                  align="right" 
                  wrapperStyle={{ paddingBottom: '10px', fontSize: '12px' }}
                  formatter={(value) => {
                    if (value === 'saleCount') return 'فروش';
                    if (value === 'mortgageCount') return 'رهن کامل';
                    if (value === 'rentCount') return 'رهن و اجاره';
                    return value;
                  }}
                />
                <Bar dataKey="saleCount" name="saleCount" fill={COLORS.sale} radius={[4, 4, 0, 0]} />
                <Bar dataKey="mortgageCount" name="mortgageCount" fill={COLORS.mortgage} radius={[4, 4, 0, 0]} />
                <Bar dataKey="rentCount" name="rentCount" fill={COLORS.rent} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 2: Donut Chart - Share of Deal Types */}
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4">
          <div>
            <h3 className="font-bold text-sm text-slate-800 flex items-center gap-2">
              <PieIcon size={18} className="text-purple-600" />
              سهم انواع معاملات از کل بازار
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              درصد توزیع معاملات فروش، رهن و اجاره
            </p>
          </div>

          <div className="h-56 w-full flex items-center justify-center">
            {pieDealData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={pieDealData}
                    cx="50%"
                    cy="50%"
                    innerRadius={45}
                    outerRadius={75}
                    paddingAngle={3}
                    dataKey="value"
                  >
                    {pieDealData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip 
                    formatter={(val: any) => [toPersianDigits(val) + ' معامله', '']}
                    contentStyle={{ direction: 'rtl', borderRadius: '12px', border: '1px solid #e2e8f0' }}
                  />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="text-xs text-slate-400">معامله‌ای در این بازه ثبت نشده است</div>
            )}
          </div>

          {/* Custom Legend */}
          <div className="grid grid-cols-3 gap-2 text-center text-xs pt-2 border-t border-slate-100">
            <div className="p-2 bg-blue-50 rounded-xl">
              <span className="block font-bold text-blue-700">فروش</span>
              <span className="text-sm font-black text-blue-900 font-mono mt-0.5 block">
                {totals.totalDeals > 0 ? toPersianDigits(Math.round((totals.saleCount / totals.totalDeals) * 100)) + '٪' : '۰٪'}
              </span>
            </div>
            <div className="p-2 bg-purple-50 rounded-xl">
              <span className="block font-bold text-purple-700">رهن کامل</span>
              <span className="text-sm font-black text-purple-900 font-mono mt-0.5 block">
                {totals.totalDeals > 0 ? toPersianDigits(Math.round((totals.mortgageCount / totals.totalDeals) * 100)) + '٪' : '۰٪'}
              </span>
            </div>
            <div className="p-2 bg-emerald-50 rounded-xl">
              <span className="block font-bold text-emerald-700">اجاره</span>
              <span className="text-sm font-black text-emerald-900 font-mono mt-0.5 block">
                {totals.totalDeals > 0 ? toPersianDigits(Math.round((totals.rentCount / totals.totalDeals) * 100)) + '٪' : '۰٪'}
              </span>
            </div>
          </div>
        </div>

      </div>

      {/* Requirement: نمودار میله‌ای با استفاده از recharts برای نمایش میزان سودآوری و درآمد کمیسیون آژانس در هر ماه */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-bold text-sm text-slate-800 flex items-center gap-2">
              <BarChart3 size={18} className="text-amber-600" />
              نمودار میله‌ای میزان سودآوری و درآمد کمیسیون آژانس در هر ماه
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              نمایش مبالغ سودآوری و درآمد حاصل از کمیسیون‌های دریافتی املاک در دوره‌های ماهانه بر حسب تومان
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs bg-amber-50 text-amber-800 font-bold px-3 py-1.5 rounded-xl border border-amber-200 font-mono">
              مجموع سودآوری کل دوره: {formatCurrency(totals.totalCommission)}
            </span>
          </div>
        </div>

        <div className="h-72 w-full" dir="ltr">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={activeDataset} margin={{ top: 10, right: 10, left: 10, bottom: 20 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} interval={0} angle={-25} textAnchor="end" />
              <YAxis 
                tick={{ fontSize: 10, fill: '#64748b' }} 
                tickFormatter={(val) => {
                  if (val >= 1000000000) return `${toPersianDigits((val / 1000000000).toFixed(1))} هـ.م`;
                  if (val >= 1000000) return `${toPersianDigits((val / 1000000).toFixed(0))} م`;
                  return toPersianDigits(val);
                }}
              />
              <Tooltip 
                formatter={(val: any) => [formatCurrency(val), 'سودآوری کمیسیون']}
                labelStyle={{ textAlign: 'right', fontWeight: 'bold' }}
                contentStyle={{ direction: 'rtl', borderRadius: '12px', border: '1px solid #e2e8f0', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }}
              />
              <Legend 
                verticalAlign="top" 
                align="right" 
                wrapperStyle={{ paddingBottom: '10px', fontSize: '12px' }}
                formatter={() => 'سودآوری و حق کمیسیون آژانس'}
              />
              <Bar dataKey="totalCommission" name="سودآوری و کمیسیون" fill="#d97706" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Chart 3: Financial Volume Trend Area Chart */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-bold text-sm text-slate-800 flex items-center gap-2">
              <TrendingUp size={18} className="text-emerald-600" />
              روند حجم گردش مالی و حق کمیسیون در طول زمان
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              مجموع مبالغ معاملات فروش و ودیعه‌ها بر حسب تومان
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs">
            <span className="flex items-center gap-1.5 text-slate-600">
              <span className="w-3 h-3 rounded-full bg-blue-600 inline-block"></span>
              ارزش معاملات فروش
            </span>
            <span className="flex items-center gap-1.5 text-slate-600">
              <span className="w-3 h-3 rounded-full bg-purple-600 inline-block"></span>
              ودیعه‌های رهن
            </span>
          </div>
        </div>

        <div className="h-64 w-full" dir="ltr">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={activeDataset} margin={{ top: 10, right: 10, left: 10, bottom: 20 }}>
              <defs>
                <linearGradient id="colorSale" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={COLORS.sale} stopOpacity={0.4}/>
                  <stop offset="95%" stopColor={COLORS.sale} stopOpacity={0.0}/>
                </linearGradient>
                <linearGradient id="colorMortgage" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={COLORS.mortgage} stopOpacity={0.4}/>
                  <stop offset="95%" stopColor={COLORS.mortgage} stopOpacity={0.0}/>
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} interval={0} angle={-25} textAnchor="end" />
              <YAxis 
                tick={{ fontSize: 10, fill: '#64748b' }} 
                tickFormatter={(val) => {
                  if (val >= 1000000000) return `${toPersianDigits((val / 1000000000).toFixed(1))} هـ.م`;
                  if (val >= 1000000) return `${toPersianDigits((val / 1000000).toFixed(0))} م`;
                  return toPersianDigits(val);
                }}
              />
              <Tooltip 
                formatter={(val: any) => [formatCurrency(val), '']}
                contentStyle={{ direction: 'rtl', borderRadius: '12px', border: '1px solid #e2e8f0' }}
              />
              <Area type="monotone" dataKey="saleTotal" name="ارزش فروش" stroke={COLORS.sale} fillOpacity={1} fill="url(#colorSale)" />
              <Area type="monotone" dataKey="mortgageTotal" name="ودیعه رهن" stroke={COLORS.mortgage} fillOpacity={1} fill="url(#colorMortgage)" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Detailed Analytical Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden space-y-3">
        <div className="p-5 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h3 className="font-bold text-base text-slate-800 flex items-center gap-2">
              <FileSpreadsheet size={19} className="text-emerald-600" />
              جدول داده‌های آماری تفکیکی معاملات
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              مشاهده ارقام و تفکیک فروش، رهن کامل و اجاره در دوره‌های مختلف
            </p>
          </div>
          <span className="text-xs bg-slate-100 text-slate-700 px-3 py-1 rounded-xl font-bold font-mono">
            {toPersianDigits(activeDataset.length)} دوره آماری
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-50/80 text-slate-600 font-bold border-b border-slate-200">
              <tr>
                <th className="p-3.5 pr-5">دوره زمانی</th>
                <th className="p-3.5 text-center">کل معاملات</th>
                <th className="p-3.5 text-blue-700">تعداد فروش</th>
                <th className="p-3.5 text-blue-700">مجموع ارزش فروش</th>
                <th className="p-3.5 text-purple-700">تعداد رهن</th>
                <th className="p-3.5 text-purple-700">مجموع ودیعه رهن</th>
                <th className="p-3.5 text-emerald-700">تعداد اجاره</th>
                <th className="p-3.5 text-emerald-700">مجموع اجاره ماهانه</th>
                <th className="p-3.5 text-amber-700">حق کمیسیون</th>
                <th className="p-3.5 text-center">سهم از کل</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {activeDataset.map((row, idx) => {
                const percentage = totals.totalDeals > 0 
                  ? Math.round((row.totalDeals / totals.totalDeals) * 100) 
                  : 0;

                return (
                  <tr key={row.key} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/40'}>
                    <td className="p-3.5 pr-5 font-bold text-slate-800">{row.name}</td>
                    <td className="p-3.5 text-center font-bold font-mono text-slate-900">
                      {toPersianDigits(row.totalDeals)}
                    </td>
                    <td className="p-3.5 font-bold font-mono text-blue-700">
                      {toPersianDigits(row.saleCount)}
                    </td>
                    <td className="p-3.5 font-mono text-slate-700">
                      {formatCurrency(row.saleTotal)}
                    </td>
                    <td className="p-3.5 font-bold font-mono text-purple-700">
                      {toPersianDigits(row.mortgageCount)}
                    </td>
                    <td className="p-3.5 font-mono text-slate-700">
                      {formatCurrency(row.mortgageTotal)}
                    </td>
                    <td className="p-3.5 font-bold font-mono text-emerald-700">
                      {toPersianDigits(row.rentCount)}
                    </td>
                    <td className="p-3.5 font-mono text-slate-700">
                      {formatCurrency(row.rentMonthlyTotal)}
                    </td>
                    <td className="p-3.5 font-mono font-bold text-amber-700">
                      {formatCurrency(row.totalCommission)}
                    </td>
                    <td className="p-3.5 text-center font-mono">
                      <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-bold">
                        {toPersianDigits(percentage)}٪
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot className="bg-slate-900 text-white font-bold border-t-2 border-slate-800 text-xs">
              <tr>
                <td className="p-4 pr-5 font-black">جمع کل دوره</td>
                <td className="p-4 text-center font-mono font-black text-amber-400">
                  {toPersianDigits(totals.totalDeals)}
                </td>
                <td className="p-4 font-mono font-black text-blue-300">
                  {toPersianDigits(totals.saleCount)}
                </td>
                <td className="p-4 font-mono font-black">
                  {formatCurrency(totals.saleTotal)}
                </td>
                <td className="p-4 font-mono font-black text-purple-300">
                  {toPersianDigits(totals.mortgageCount)}
                </td>
                <td className="p-4 font-mono font-black">
                  {formatCurrency(totals.mortgageTotal)}
                </td>
                <td className="p-4 font-mono font-black text-emerald-300">
                  {toPersianDigits(totals.rentCount)}
                </td>
                <td className="p-4 font-mono font-black">
                  {formatCurrency(totals.rentMonthlyTotal)}
                </td>
                <td className="p-4 font-mono font-black text-amber-400">
                  {formatCurrency(totals.totalCommission)}
                </td>
                <td className="p-4 text-center font-mono font-black text-emerald-400">
                  ۱۰۰٪
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

    </div>
  );
}
