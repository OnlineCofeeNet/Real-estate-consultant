import React, { useState, useMemo, useRef } from 'react';
import { db, useLiveQuery } from '../db/db';
import { 
  BarChart, Bar, LineChart, Line, AreaChart, Area, PieChart, Pie, Cell,
  ComposedChart, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer 
} from 'recharts';
import { 
  TrendingUp, 
  Calendar, 
  FileSpreadsheet, 
  Download, 
  Image as ImageIcon, 
  FileText, 
  Palette, 
  Sliders, 
  Coins, 
  ArrowUpRight, 
  ArrowDownRight, 
  DollarSign, 
  Receipt, 
  Layers, 
  Filter, 
  Eye, 
  Check, 
  ChevronDown,
  RefreshCw,
  Sparkles
} from 'lucide-react';
import * as XLSX from 'xlsx';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import moment from 'moment-jalaali';
import toast from 'react-hot-toast';
import { toPersianDigits, toEnglishDigits, formatCurrency } from '../utils/format';
import type { Contract, ExpenseRecord } from '../types';

type ChartType = 'bar' | 'line' | 'area' | 'pie' | 'composed';
type DatePreset = 'all' | 'today' | '7days' | 'month' | 'quarter' | 'year' | 'custom';
type ColorTheme = 'emerald' | 'navy' | 'sunset' | 'royal' | 'cyber';
type FinancialView = 'monthly_trend' | 'deal_types' | 'payment_methods' | 'expenses';

const JALALI_MONTH_NAMES = [
  'فروردین', 'اردیبهشت', 'خرداد', 
  'تیر', 'مرداد', 'شهریور', 
  'مهر', 'آبان', 'آذر', 
  'دی', 'بهمن', 'اسفند'
];

// Color palettes for customization
const THEMES: Record<ColorTheme, {
  name: string;
  primary: string;
  secondary: string;
  accent: string;
  warning: string;
  neutral: string;
  pie: string[];
}> = {
  emerald: {
    name: 'زمردی مالی (سبز و نعنایی)',
    primary: '#059669', // Emerald
    secondary: '#0284c7', // Sky
    accent: '#10b981', // Mint
    warning: '#f59e0b', // Amber
    neutral: '#64748b', // Slate
    pie: ['#059669', '#0284c7', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899']
  },
  navy: {
    name: 'سرمه‌ای نیلی (حرفه‌ای)',
    primary: '#1e3a8a', // Dark Navy
    secondary: '#3b82f6', // Blue
    accent: '#06b6d4', // Cyan
    warning: '#f97316', // Orange
    neutral: '#475569', // Slate
    pie: ['#1e3a8a', '#3b82f6', '#06b6d4', '#f97316', '#10b981', '#a855f7']
  },
  sunset: {
    name: 'غروب کهربایی (گرم)',
    primary: '#d97706', // Amber
    secondary: '#e11d48', // Rose
    accent: '#f97316', // Orange
    warning: '#84cc16', // Lime
    neutral: '#71717a', // Zinc
    pie: ['#d97706', '#e11d48', '#f97316', '#eab308', '#ec4899', '#6366f1']
  },
  royal: {
    name: 'بنفش سلطنتی (لوکس)',
    primary: '#7c3aed', // Violet
    secondary: '#ec4899', // Pink
    accent: '#3b82f6', // Blue
    warning: '#f59e0b', // Amber
    neutral: '#6b7280', // Gray
    pie: ['#7c3aed', '#ec4899', '#3b82f6', '#10b981', '#f59e0b', '#06b6d4']
  },
  cyber: {
    name: 'نئون سایبری (کنتراست بالا)',
    primary: '#06b6d4', // Cyan
    secondary: '#f43f5e', // Rose
    accent: '#8b5cf6', // Purple
    warning: '#10b981', // Emerald
    neutral: '#94a3b8', // Slate
    pie: ['#06b6d4', '#f43f5e', '#8b5cf6', '#10b981', '#facc15', '#38bdf8']
  }
};

export const FinancialDashboardWidget: React.FC = () => {
  const widgetRef = useRef<HTMLDivElement>(null);

  // Live queries
  const contracts = useLiveQuery(() => db.contracts.toArray()) || [];
  const expenses = useLiveQuery(() => db.expenses.toArray()) || [];
  const settings = useLiveQuery(() => db.settings.get(1));

  // Current Jalali date
  const todayJalali = moment().format('jYYYY/jMM/jDD');
  const currentJYear = parseInt(moment().format('jYYYY'), 10) || 1404;
  const currentJMonth = parseInt(moment().format('jMM'), 10) || 1;

  // Filter States
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [customStartDate, setCustomStartDate] = useState(`${currentJYear}/01/01`);
  const [customEndDate, setCustomEndDate] = useState(todayJalali);

  // Appearance & Customization States
  const [activeView, setActiveView] = useState<FinancialView>('monthly_trend');
  const [chartType, setChartType] = useState<ChartType>('bar');
  const [colorTheme, setColorTheme] = useState<ColorTheme>('emerald');
  const [showGrid, setShowGrid] = useState(true);
  const [showDots, setShowDots] = useState(true);
  const [isCurved, setIsCurved] = useState(true);
  const [showCustomizer, setShowCustomizer] = useState(false);

  // Export Loading States
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingImg, setExportingImg] = useState(false);

  const themeColors = THEMES[colorTheme];

  // Helper to parse dates into comparable Jalali integer (YYYYMMDD)
  const toJalaliInt = (dateStr?: string | number): number => {
    if (!dateStr) return 0;
    try {
      if (typeof dateStr === 'number') {
        const m = moment(dateStr);
        return parseInt(m.format('jYYYYjMMjDD'), 10);
      }
      const eng = toEnglishDigits(String(dateStr).trim());
      const parts = eng.split(/[\/\-]/);
      if (parts.length === 3) {
        const y = parts[0].padStart(4, '0');
        const m = parts[1].padStart(2, '0');
        const d = parts[2].padStart(2, '0');
        return parseInt(`${y}${m}${d}`, 10);
      }
    } catch {}
    return 0;
  };

  // Compute Active Date Bounds
  const { minDateInt, maxDateInt } = useMemo(() => {
    const nowM = moment();
    const todayInt = parseInt(nowM.format('jYYYYjMMjDD'), 10);

    if (datePreset === 'today') {
      return { minDateInt: todayInt, maxDateInt: todayInt };
    }
    if (datePreset === '7days') {
      const past7 = moment().subtract(7, 'days').format('jYYYYjMMjDD');
      return { minDateInt: parseInt(past7, 10), maxDateInt: todayInt };
    }
    if (datePreset === 'month') {
      const mStart = parseInt(`${currentJYear}${String(currentJMonth).padStart(2, '0')}01`, 10);
      const mEnd = parseInt(`${currentJYear}${String(currentJMonth).padStart(2, '0')}31`, 10);
      return { minDateInt: mStart, maxDateInt: mEnd };
    }
    if (datePreset === 'quarter') {
      const qStartMonth = Math.max(1, currentJMonth - 2);
      const qStart = parseInt(`${currentJYear}${String(qStartMonth).padStart(2, '0')}01`, 10);
      return { minDateInt: qStart, maxDateInt: todayInt };
    }
    if (datePreset === 'year') {
      const yStart = parseInt(`${currentJYear}0101`, 10);
      const yEnd = parseInt(`${currentJYear}1229`, 10);
      return { minDateInt: yStart, maxDateInt: yEnd };
    }
    if (datePreset === 'custom') {
      return {
        minDateInt: toJalaliInt(customStartDate),
        maxDateInt: toJalaliInt(customEndDate) || 99999999
      };
    }
    // 'all'
    return { minDateInt: 0, maxDateInt: 99999999 };
  }, [datePreset, currentJYear, currentJMonth, customStartDate, customEndDate]);

  // Filtered Contracts
  const filteredContracts = useMemo(() => {
    return contracts.filter(c => {
      if (c.status === 'cancelled') return false;
      const cDateInt = toJalaliInt(c.date || c.createdAt);
      if (cDateInt === 0) return true;
      return cDateInt >= minDateInt && cDateInt <= maxDateInt;
    });
  }, [contracts, minDateInt, maxDateInt]);

  // Filtered Expenses
  const filteredExpenses = useMemo(() => {
    return expenses.filter(e => {
      const eDateInt = toJalaliInt(e.date || e.createdAt);
      if (eDateInt === 0) return true;
      return eDateInt >= minDateInt && eDateInt <= maxDateInt;
    });
  }, [expenses, minDateInt, maxDateInt]);

  // Financial KPI Aggregations
  const totalRevenue = useMemo(() => {
    return filteredContracts.reduce((sum, c) => {
      const comm = Number(c.totalCommission) || Number(c.commission) || 0;
      return sum + comm;
    }, 0);
  }, [filteredContracts]);

  const totalExpenseAmount = useMemo(() => {
    return filteredExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  }, [filteredExpenses]);

  const netProfit = totalRevenue - totalExpenseAmount;
  const profitMarginPercent = totalRevenue > 0 ? Math.round((netProfit / totalRevenue) * 100) : 0;

  const totalContractVolume = useMemo(() => {
    return filteredContracts.reduce((sum, c) => {
      const val = Number(c.price) || Number(c.mortgage) || 0;
      return sum + val;
    }, 0);
  }, [filteredContracts]);

  const avgCommission = filteredContracts.length > 0 
    ? Math.round(totalRevenue / filteredContracts.length) 
    : 0;

  // 1. Monthly Trend Data (12 Jalali Months for current year)
  const monthlyTrendData = useMemo(() => {
    const monthlyMap = JALALI_MONTH_NAMES.map((name, idx) => ({
      monthIndex: idx + 1,
      name,
      revenue: 0,
      expense: 0,
      profit: 0,
      contractCount: 0
    }));

    filteredContracts.forEach(c => {
      try {
        const eng = toEnglishDigits(String(c.date || ''));
        const parts = eng.split(/[\/\-]/);
        if (parts.length >= 2) {
          const m = parseInt(parts[1], 10);
          if (m >= 1 && m <= 12) {
            const comm = Number(c.totalCommission) || Number(c.commission) || 0;
            monthlyMap[m - 1].revenue += comm;
            monthlyMap[m - 1].contractCount += 1;
          }
        }
      } catch {}
    });

    filteredExpenses.forEach(e => {
      try {
        const eng = toEnglishDigits(String(e.date || ''));
        const parts = eng.split(/[\/\-]/);
        if (parts.length >= 2) {
          const m = parseInt(parts[1], 10);
          if (m >= 1 && m <= 12) {
            monthlyMap[m - 1].expense += (Number(e.amount) || 0);
          }
        }
      } catch {}
    });

    monthlyMap.forEach(item => {
      item.profit = item.revenue - item.expense;
    });

    return monthlyMap;
  }, [filteredContracts, filteredExpenses]);

  // 2. Deal Types Breakdown Data
  const dealTypesData = useMemo(() => {
    const counts: Record<string, { name: string; revenue: number; count: number }> = {
      sale: { name: 'مبایعه‌نامه (فروش)', revenue: 0, count: 0 },
      mortgage: { name: 'رهن کامل', revenue: 0, count: 0 },
      rent: { name: 'اجاره و رهن/اجاره', revenue: 0, count: 0 },
      presale: { name: 'پیش‌فروش', revenue: 0, count: 0 },
      other: { name: 'سایر معاملات', revenue: 0, count: 0 }
    };

    filteredContracts.forEach(c => {
      let key = 'other';
      if (c.type === 'sale') key = 'sale';
      else if (c.type === 'rent') {
        key = (!c.rent || c.rent === 0) ? 'mortgage' : 'rent';
      } else if (c.type === 'presale') key = 'presale';

      const comm = Number(c.totalCommission) || Number(c.commission) || 0;
      if (counts[key]) {
        counts[key].revenue += comm;
        counts[key].count += 1;
      }
    });

    return Object.values(counts).filter(i => i.revenue > 0 || i.count > 0);
  }, [filteredContracts]);

  // 3. Payment Methods Breakdown
  const paymentMethodsData = useMemo(() => {
    const methodMap: Record<string, { name: string; value: number }> = {
      pos: { name: 'دستگاه کارتخوان (POS)', value: 0 },
      cheque: { name: 'چک صیادی', value: 0 },
      transfer: { name: 'انتقال شبا / پایا', value: 0 },
      card: { name: 'کارت به کارت', value: 0 },
      cash: { name: 'نقدی', value: 0 }
    };

    filteredContracts.forEach(c => {
      const pm = (c.paymentMethod || 'pos').toLowerCase();
      const comm = Number(c.totalCommission) || Number(c.commission) || 0;
      if (methodMap[pm]) {
        methodMap[pm].value += comm;
      } else {
        methodMap['pos'].value += comm;
      }
    });

    return Object.values(methodMap).filter(i => i.value > 0);
  }, [filteredContracts]);

  // 4. Expenses Breakdown by Category
  const expenseCategoriesData = useMemo(() => {
    const catMap: Record<string, number> = {};
    filteredExpenses.forEach(e => {
      const cat = e.category?.trim() || 'سایر هزینه‌ها';
      catMap[cat] = (catMap[cat] || 0) + (Number(e.amount) || 0);
    });

    return Object.entries(catMap).map(([name, value]) => ({ name, value }));
  }, [filteredExpenses]);

  // EXPORT 1: Export to Excel (.xlsx)
  const handleExportExcel = () => {
    try {
      const wb = XLSX.utils.book_new();

      // Sheet 1: Financial Summary KPIs
      const summaryRows = [
        ['گزارش مالی و ترازنامه معاملات ملکی'],
        ['نام مشاور املاک:', settings?.agencyName || 'مشاورین املاک'],
        ['بازه گزارش‌گیری:', datePreset === 'all' ? 'کل دوره' : `${customStartDate} تا ${customEndDate}`],
        ['تاریخ خروجی:', todayJalali],
        [],
        ['شاخص کلیدی', 'مقدار (تومان)'],
        ['کل درآمد کمیسیون‌ها', totalRevenue],
        ['کل هزینه‌های جاری', totalExpenseAmount],
        ['سود خالص', netProfit],
        ['حجم کل معاملات', totalContractVolume],
        ['تعداد معاملات', filteredContracts.length],
        ['میانگین کمیسیون هر معامله', avgCommission],
      ];
      const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
      XLSX.utils.book_append_sheet(wb, wsSummary, 'خلاصه مالی');

      // Sheet 2: Contracts & Invoicing Ledger
      const contractRows = filteredContracts.map((c, idx) => ({
        'ردیف': idx + 1,
        'شماره قرارداد': c.contractNumber || `CNT-${c.id}`,
        'تاریخ شمسی': c.date || '-',
        'نوع معامله': c.type === 'sale' ? 'فروش' : c.type === 'rent' ? 'اجاره' : c.type,
        'مبلغ کل معامله (تومان)': Number(c.price) || Number(c.mortgage) || 0,
        'کمیسیون خریدار': Number(c.buyerCommission) || 0,
        'کمیسیون فروشنده': Number(c.sellerCommission) || 0,
        'مجموع کمیسیون دریافتی': Number(c.totalCommission) || Number(c.commission) || 0,
        'روش پرداخت': c.paymentMethod || 'کارتخوان',
        'وضعیت': c.status || 'فعال'
      }));
      const wsContracts = XLSX.utils.json_to_sheet(contractRows);
      XLSX.utils.book_append_sheet(wb, wsContracts, 'فهرست قراردادها');

      // Sheet 3: Expenses Ledger
      if (filteredExpenses.length > 0) {
        const expenseRows = filteredExpenses.map((e, idx) => ({
          'ردیف': idx + 1,
          'عنوان هزینه': e.title || '-',
          'دسته‌بندی': e.category || 'عمومی',
          'تاریخ': e.date || '-',
          'مبلغ (تومان)': Number(e.amount) || 0,
          'توضیحات': e.description || '-'
        }));
        const wsExpenses = XLSX.utils.json_to_sheet(expenseRows);
        XLSX.utils.book_append_sheet(wb, wsExpenses, 'هزینه‌های جاری');
      }

      XLSX.writeFile(wb, `گزارش_مالی_املاک_${moment().format('jYYYY-jMM-jDD')}.xlsx`);
      toast.success('فایل اکسل گزارش مالی با موفقیت دانلود شد 📊');
    } catch (e: any) {
      toast.error('خطا در تولید فایل اکسل: ' + (e?.message || 'نامشخص'));
    }
  };

  // EXPORT 2: Export as High-Resolution PNG Image
  const handleExportImage = async () => {
    if (!widgetRef.current) return;
    setExportingImg(true);
    const toastId = toast.loading('در حال آماده‌سازی تصویر باکیفیت...');
    try {
      const canvas = await html2canvas(widgetRef.current, {
        scale: 2.5,
        useCORS: true,
        backgroundColor: '#ffffff',
        logging: false
      });
      const link = document.createElement('a');
      link.download = `نمودار_مالی_املاک_${moment().format('jYYYY-jMM-jDD')}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
      toast.success('تصویر نمودار مالی با موفقیت ذخیره شد 🖼️', { id: toastId });
    } catch (err: any) {
      toast.error('خطا در صدور تصویر: ' + (err?.message || 'نامشخص'), { id: toastId });
    } finally {
      setExportingImg(false);
    }
  };

  // EXPORT 3: Export as PDF Report
  const handleExportPdf = async () => {
    if (!widgetRef.current) return;
    setExportingPdf(true);
    const toastId = toast.loading('در حال تولید گزارش رسمی PDF...');
    try {
      const canvas = await html2canvas(widgetRef.current, {
        scale: 2.2,
        useCORS: true,
        backgroundColor: '#ffffff',
        logging: false
      });
      const imgData = canvas.toDataURL('image/jpeg', 0.95);

      const pdf = new jsPDF({
        orientation: 'landscape',
        unit: 'mm',
        format: 'a4'
      });

      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();

      // Fit canvas image proportionally inside PDF page with padding
      const margin = 10;
      const availWidth = pageWidth - (margin * 2);
      const availHeight = pageHeight - (margin * 2);

      const imgWidth = availWidth;
      const imgHeight = (canvas.height * imgWidth) / canvas.width;

      pdf.addImage(imgData, 'JPEG', margin, margin, imgWidth, Math.min(imgHeight, availHeight));
      pdf.save(`گزارش_جامع_مالی_املاک_${moment().format('jYYYY-jMM-jDD')}.pdf`);
      toast.success('فایل PDF با موفقیت دانلود شد 📄', { id: toastId });
    } catch (err: any) {
      toast.error('خطا در صدور PDF: ' + (err?.message || 'نامشخص'), { id: toastId });
    } finally {
      setExportingPdf(false);
    }
  };

  // Tooltip Formatter
  const currencyFormatter = (value: any) => [`${formatCurrency(Number(value))} تومان`, ''];

  // Render the Selected Recharts Chart
  const renderChart = () => {
    // 1. Deal Types View
    if (activeView === 'deal_types') {
      if (chartType === 'pie') {
        return (
          <ResponsiveContainer width="100%" height={320}>
            <PieChart>
              <Pie
                data={dealTypesData}
                dataKey="revenue"
                nameKey="name"
                cx="50%"
                cy="50%"
                outerRadius={105}
                innerRadius={50}
                paddingAngle={4}
                label={({ name, percent }) => `${name} (${toPersianDigits(Math.round((percent || 0) * 100))}%)`}
              >
                {dealTypesData.map((_, i) => (
                  <Cell key={`cell-${i}`} fill={themeColors.pie[i % themeColors.pie.length]} />
                ))}
              </Pie>
              <Tooltip formatter={currencyFormatter} contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0', direction: 'rtl' }} />
              <Legend />
            </PieChart>
          </ResponsiveContainer>
        );
      }
      return (
        <ResponsiveContainer width="100%" height={320}>
          <BarChart data={dealTypesData} margin={{ top: 10, right: 10, left: 10, bottom: 20 }}>
            {showGrid && <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />}
            <XAxis dataKey="name" stroke="#64748b" tick={{ fontSize: 11 }} />
            <YAxis stroke="#64748b" tickFormatter={(v) => `${Math.round(v / 1_000_000)}M`} />
            <Tooltip formatter={currencyFormatter} contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0', direction: 'rtl' }} />
            <Bar dataKey="revenue" name="درآمد کمیسیون (تومان)" radius={[8, 8, 0, 0]}>
              {dealTypesData.map((_, i) => (
                <Cell key={`cell-${i}`} fill={themeColors.pie[i % themeColors.pie.length]} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      );
    }

    // 2. Payment Methods View
    if (activeView === 'payment_methods') {
      return (
        <ResponsiveContainer width="100%" height={320}>
          <PieChart>
            <Pie
              data={paymentMethodsData}
              dataKey="value"
              nameKey="name"
              cx="50%"
              cy="50%"
              outerRadius={100}
              innerRadius={45}
              paddingAngle={5}
              label={({ name, percent }) => `${name}: ${toPersianDigits(Math.round((percent || 0) * 100))}%`}
            >
              {paymentMethodsData.map((_, i) => (
                <Cell key={`cell-pm-${i}`} fill={themeColors.pie[i % themeColors.pie.length]} />
              ))}
            </Pie>
            <Tooltip formatter={currencyFormatter} contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0', direction: 'rtl' }} />
            <Legend />
          </PieChart>
        </ResponsiveContainer>
      );
    }

    // 3. Expenses View
    if (activeView === 'expenses') {
      if (expenseCategoriesData.length === 0) {
        return (
          <div className="h-80 flex flex-col items-center justify-center text-slate-400 text-xs">
            <Receipt size={32} className="mb-2 text-slate-300" />
            <span>هزینه‌ای در این بازه تاریخی ثبت نشده است.</span>
          </div>
        );
      }
      return (
        <ResponsiveContainer width="100%" height={320}>
          <BarChart data={expenseCategoriesData} margin={{ top: 10, right: 10, left: 10, bottom: 20 }}>
            {showGrid && <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />}
            <XAxis dataKey="name" stroke="#64748b" tick={{ fontSize: 11 }} />
            <YAxis stroke="#64748b" tickFormatter={(v) => `${Math.round(v / 1_000_000)}M`} />
            <Tooltip formatter={currencyFormatter} contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0', direction: 'rtl' }} />
            <Bar dataKey="value" name="مبلغ هزینه (تومان)" fill={themeColors.warning} radius={[8, 8, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      );
    }

    // 4. Primary View: Monthly Trend
    if (chartType === 'line') {
      return (
        <ResponsiveContainer width="100%" height={320}>
          <LineChart data={monthlyTrendData} margin={{ top: 10, right: 10, left: 10, bottom: 10 }}>
            {showGrid && <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />}
            <XAxis dataKey="name" stroke="#64748b" tick={{ fontSize: 11 }} />
            <YAxis stroke="#64748b" tickFormatter={(v) => `${Math.round(v / 1_000_000)}M`} />
            <Tooltip formatter={currencyFormatter} contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0', direction: 'rtl' }} />
            <Legend />
            <Line 
              type={isCurved ? 'monotone' : 'linear'} 
              dataKey="revenue" 
              name="درآمد کمیسیون" 
              stroke={themeColors.primary} 
              strokeWidth={3}
              dot={showDots}
            />
            <Line 
              type={isCurved ? 'monotone' : 'linear'} 
              dataKey="profit" 
              name="سود خالص" 
              stroke={themeColors.accent} 
              strokeWidth={2.5}
              strokeDasharray="4 4"
              dot={showDots}
            />
            <Line 
              type={isCurved ? 'monotone' : 'linear'} 
              dataKey="expense" 
              name="هزینه‌ها" 
              stroke={themeColors.warning} 
              strokeWidth={2}
              dot={showDots}
            />
          </LineChart>
        </ResponsiveContainer>
      );
    }

    if (chartType === 'area') {
      return (
        <ResponsiveContainer width="100%" height={320}>
          <AreaChart data={monthlyTrendData} margin={{ top: 10, right: 10, left: 10, bottom: 10 }}>
            <defs>
              <linearGradient id="colorRev" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor={themeColors.primary} stopOpacity={0.8}/>
                <stop offset="95%" stopColor={themeColors.primary} stopOpacity={0.05}/>
              </linearGradient>
              <linearGradient id="colorProfit" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor={themeColors.accent} stopOpacity={0.8}/>
                <stop offset="95%" stopColor={themeColors.accent} stopOpacity={0.05}/>
              </linearGradient>
            </defs>
            {showGrid && <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />}
            <XAxis dataKey="name" stroke="#64748b" tick={{ fontSize: 11 }} />
            <YAxis stroke="#64748b" tickFormatter={(v) => `${Math.round(v / 1_000_000)}M`} />
            <Tooltip formatter={currencyFormatter} contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0', direction: 'rtl' }} />
            <Legend />
            <Area 
              type={isCurved ? 'monotone' : 'linear'} 
              dataKey="revenue" 
              name="درآمد ناخالص" 
              stroke={themeColors.primary} 
              fillOpacity={1} 
              fill="url(#colorRev)" 
            />
            <Area 
              type={isCurved ? 'monotone' : 'linear'} 
              dataKey="profit" 
              name="سود خالص" 
              stroke={themeColors.accent} 
              fillOpacity={1} 
              fill="url(#colorProfit)" 
            />
          </AreaChart>
        </ResponsiveContainer>
      );
    }

    if (chartType === 'composed') {
      return (
        <ResponsiveContainer width="100%" height={320}>
          <ComposedChart data={monthlyTrendData} margin={{ top: 10, right: 10, left: 10, bottom: 10 }}>
            {showGrid && <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />}
            <XAxis dataKey="name" stroke="#64748b" tick={{ fontSize: 11 }} />
            <YAxis stroke="#64748b" tickFormatter={(v) => `${Math.round(v / 1_000_000)}M`} />
            <Tooltip formatter={currencyFormatter} contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0', direction: 'rtl' }} />
            <Legend />
            <Bar dataKey="revenue" name="درآمد کل (تومان)" fill={themeColors.primary} radius={[6, 6, 0, 0]} />
            <Bar dataKey="expense" name="هزینه (تومان)" fill={themeColors.warning} radius={[6, 6, 0, 0]} />
            <Line 
              type={isCurved ? 'monotone' : 'linear'} 
              dataKey="profit" 
              name="سود خالص" 
              stroke={themeColors.secondary} 
              strokeWidth={3} 
              dot={showDots}
            />
          </ComposedChart>
        </ResponsiveContainer>
      );
    }

    // Default: Multi-Bar Chart
    return (
      <ResponsiveContainer width="100%" height={320}>
        <BarChart data={monthlyTrendData} margin={{ top: 10, right: 10, left: 10, bottom: 10 }}>
          {showGrid && <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />}
          <XAxis dataKey="name" stroke="#64748b" tick={{ fontSize: 11 }} />
          <YAxis stroke="#64748b" tickFormatter={(v) => `${Math.round(v / 1_000_000)}M`} />
          <Tooltip formatter={currencyFormatter} contentStyle={{ borderRadius: '12px', border: '1px solid #e2e8f0', direction: 'rtl' }} />
          <Legend />
          <Bar dataKey="revenue" name="درآمد کمیسیون" fill={themeColors.primary} radius={[6, 6, 0, 0]} />
          <Bar dataKey="profit" name="سود خالص" fill={themeColors.accent} radius={[6, 6, 0, 0]} />
          <Bar dataKey="expense" name="هزینه‌ها" fill={themeColors.warning} radius={[6, 6, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    );
  };

  return (
    <div 
      ref={widgetRef}
      className="bg-white rounded-3xl border-2 border-emerald-200 dark:border-emerald-800 shadow-sm overflow-hidden p-5 sm:p-6 space-y-6"
      dir="rtl"
    >
      {/* 1. Header with Title & Export Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-emerald-600 to-teal-500 text-white flex items-center justify-center shadow-md">
              <TrendingUp size={22} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base sm:text-lg font-black text-slate-800">
                  پیشخوان تحلیل و گزارش‌های مالی املاک
                </h3>
                <span className="text-[11px] bg-emerald-100 text-emerald-800 font-bold px-2.5 py-0.5 rounded-full border border-emerald-200">
                  داشبورد هوشمند
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                نمودارهای تفکیکی درآمد کمیسیون، هزینه‌ها، سود خالص و روش‌های تسویه با قابلیت شخصی‌سازی
              </p>
            </div>
          </div>
        </div>

        {/* Export Buttons: PDF, Excel, Image */}
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleExportPdf}
            disabled={exportingPdf}
            className="px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold flex items-center gap-1.5 transition-all shadow-2xs cursor-pointer active:scale-95"
            title="خروجی گزارش رسمی در قالب فایل PDF"
          >
            <FileText size={15} className="text-rose-600" />
            <span>{exportingPdf ? 'در حال صدور...' : 'خروجی PDF'}</span>
          </button>

          <button
            type="button"
            onClick={handleExportExcel}
            className="px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-bold flex items-center gap-1.5 transition-all shadow-2xs cursor-pointer active:scale-95"
            title="خروجی کامل جدول مالی در قالب اکسل"
          >
            <FileSpreadsheet size={15} className="text-emerald-600" />
            <span>خروجی اکسل</span>
          </button>

          <button
            type="button"
            onClick={handleExportImage}
            disabled={exportingImg}
            className="px-3 py-2 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 text-xs font-bold flex items-center gap-1.5 transition-all shadow-2xs cursor-pointer active:scale-95"
            title="ذخیره نمودار به صورت عکس PNG"
          >
            <ImageIcon size={15} className="text-sky-600" />
            <span>{exportingImg ? 'در حال تصویربرداری...' : 'ذخیره عکس'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowCustomizer(!showCustomizer)}
            className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all border cursor-pointer ${
              showCustomizer 
                ? 'bg-slate-900 text-white border-slate-900' 
                : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'
            }`}
          >
            <Sliders size={15} />
            <span>شخصی‌سازی ظاهر</span>
          </button>
        </div>
      </div>

      {/* 2. Quick KPI Stat Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {/* KPI 1: کل درآمد کمیسیون */}
        <div className="bg-gradient-to-br from-emerald-50/80 to-teal-50/40 border border-emerald-200/80 rounded-2xl p-3.5 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-xs font-bold text-emerald-900">درآمد کل کمیسیون</span>
            <div className="w-6 h-6 rounded-lg bg-emerald-500 text-white flex items-center justify-center">
              <DollarSign size={13} />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-black text-emerald-950 font-mono">
            {formatCurrency(totalRevenue)}
          </div>
          <div className="text-[10px] text-emerald-700 mt-1 flex items-center gap-1 font-semibold">
            <span>تومان</span>
            <span>·</span>
            <span>{toPersianDigits(filteredContracts.length)} معامله</span>
          </div>
        </div>

        {/* KPI 2: هزینه‌های آژانس */}
        <div className="bg-gradient-to-br from-amber-50/80 to-orange-50/40 border border-amber-200/80 rounded-2xl p-3.5 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-xs font-bold text-amber-900">کل هزینه‌های جاری</span>
            <div className="w-6 h-6 rounded-lg bg-amber-500 text-white flex items-center justify-center">
              <Receipt size={13} />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-black text-amber-950 font-mono">
            {formatCurrency(totalExpenseAmount)}
          </div>
          <div className="text-[10px] text-amber-700 mt-1 flex items-center gap-1 font-semibold">
            <span>تومان</span>
            <span>·</span>
            <span>{toPersianDigits(filteredExpenses.length)} سند هزینه</span>
          </div>
        </div>

        {/* KPI 3: سود خالص */}
        <div className="bg-gradient-to-br from-sky-50/80 to-blue-50/40 border border-sky-200/80 rounded-2xl p-3.5 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-xs font-bold text-sky-900">سود خالص آژانس</span>
            <div className="w-6 h-6 rounded-lg bg-sky-600 text-white flex items-center justify-center">
              <Coins size={13} />
            </div>
          </div>
          <div className={`text-xl sm:text-2xl font-black font-mono ${netProfit >= 0 ? 'text-sky-950' : 'text-rose-600'}`}>
            {formatCurrency(netProfit)}
          </div>
          <div className="text-[10px] text-sky-700 mt-1 flex items-center gap-1 font-semibold">
            <span>حاشیه سود: {toPersianDigits(profitMarginPercent)}%</span>
          </div>
        </div>

        {/* KPI 4: میانگین کمیسیون هر معامله */}
        <div className="bg-gradient-to-br from-purple-50/80 to-indigo-50/40 border border-purple-200/80 rounded-2xl p-3.5 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-xs font-bold text-purple-900">میانگین کمیسیون هر فایل</span>
            <div className="w-6 h-6 rounded-lg bg-purple-600 text-white flex items-center justify-center">
              <ArrowUpRight size={13} />
            </div>
          </div>
          <div className="text-xl sm:text-2xl font-black text-purple-950 font-mono">
            {formatCurrency(avgCommission)}
          </div>
          <div className="text-[10px] text-purple-700 mt-1 flex items-center gap-1 font-semibold">
            <span>تومان به ازای قرارداد</span>
          </div>
        </div>
      </div>

      {/* 3. Date Range Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 p-3 rounded-2xl border border-slate-200 text-xs">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-slate-500 font-bold flex items-center gap-1">
            <Calendar size={14} className="text-emerald-600" />
            <span>بازه زمانی گزارش:</span>
          </span>

          {[
            { id: 'all', label: 'کل دوره' },
            { id: 'today', label: 'امروز' },
            { id: '7days', label: '۷ روز اخیر' },
            { id: 'month', label: 'ماه جاری' },
            { id: 'quarter', label: '۳ ماه اخیر' },
            { id: 'year', label: 'امسال' },
            { id: 'custom', label: 'بازه دلخواه' }
          ].map(p => (
            <button
              key={p.id}
              type="button"
              onClick={() => setDatePreset(p.id as DatePreset)}
              className={`px-2.5 py-1 rounded-lg font-bold transition-all cursor-pointer ${
                datePreset === p.id 
                  ? 'bg-emerald-600 text-white shadow-xs' 
                  : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        {/* Custom Date Inputs if 'custom' is active */}
        {datePreset === 'custom' && (
          <div className="flex items-center gap-2 animate-in fade-in">
            <div className="flex items-center gap-1">
              <span className="text-slate-500 font-medium">از:</span>
              <input
                type="text"
                dir="ltr"
                placeholder="1404/01/01"
                value={customStartDate}
                onChange={e => setCustomStartDate(e.target.value)}
                className="w-24 bg-white border border-slate-300 rounded-lg px-2 py-1 text-center font-mono text-xs outline-none focus:border-emerald-500"
              />
            </div>
            <div className="flex items-center gap-1">
              <span className="text-slate-500 font-medium">تا:</span>
              <input
                type="text"
                dir="ltr"
                placeholder={todayJalali}
                value={customEndDate}
                onChange={e => setCustomEndDate(e.target.value)}
                className="w-24 bg-white border border-slate-300 rounded-lg px-2 py-1 text-center font-mono text-xs outline-none focus:border-emerald-500"
              />
            </div>
          </div>
        )}
      </div>

      {/* 4. Customizer Panel (Appearance, Palette, Curve, Grid) */}
      {showCustomizer && (
        <div className="bg-gradient-to-r from-slate-900 to-slate-800 text-white p-4 rounded-2xl space-y-3 animate-in slide-in-from-top-2 text-xs">
          <div className="flex items-center justify-between border-b border-slate-700 pb-2">
            <div className="flex items-center gap-2 font-bold">
              <Palette size={16} className="text-emerald-400" />
              <span>شخصی‌سازی ظاهر و تنظیمات گرافیکی نمودارها</span>
            </div>
            <button
              type="button"
              onClick={() => setShowCustomizer(false)}
              className="text-slate-400 hover:text-white cursor-pointer"
            >
              بستن پنل
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 pt-1">
            {/* Color Palette Selector */}
            <div>
              <label className="block text-slate-300 font-bold mb-1.5">پالت رنگی نمودارها:</label>
              <select
                value={colorTheme}
                onChange={e => setColorTheme(e.target.value as ColorTheme)}
                className="w-full bg-slate-800 border border-slate-700 text-white rounded-xl px-2.5 py-1.5 text-xs outline-none focus:border-emerald-500 cursor-pointer"
              >
                {Object.entries(THEMES).map(([k, v]) => (
                  <option key={k} value={k}>{v.name}</option>
                ))}
              </select>
            </div>

            {/* Chart Type Selector */}
            <div>
              <label className="block text-slate-300 font-bold mb-1.5">مدل نمودار اصلی:</label>
              <div className="grid grid-cols-4 gap-1">
                {(['bar', 'line', 'area', 'composed'] as ChartType[]).map(t => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setChartType(t)}
                    className={`py-1 rounded-lg text-center font-bold text-[11px] transition-all cursor-pointer ${
                      chartType === t ? 'bg-emerald-500 text-white' : 'bg-slate-700/60 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {t === 'bar' ? 'میله‌ای' : t === 'line' ? 'خطی' : t === 'area' ? 'مساحتی' : 'ترکیبی'}
                  </button>
                ))}
              </div>
            </div>

            {/* Grid & Dots Toggles */}
            <div className="flex flex-col justify-center space-y-2">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={showGrid}
                  onChange={e => setShowGrid(e.target.checked)}
                  className="rounded text-emerald-500 focus:ring-0 cursor-pointer"
                />
                <span className="text-slate-300 font-medium">نمایش خطوط شطرنجی (Grid)</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={showDots}
                  onChange={e => setShowDots(e.target.checked)}
                  className="rounded text-emerald-500 focus:ring-0 cursor-pointer"
                />
                <span className="text-slate-300 font-medium">نمایش نقاط داده (Data Dots)</span>
              </label>
            </div>

            {/* Line Smoothing Toggle */}
            <div className="flex flex-col justify-center space-y-2">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={isCurved}
                  onChange={e => setIsCurved(e.target.checked)}
                  className="rounded text-emerald-500 focus:ring-0 cursor-pointer"
                />
                <span className="text-slate-300 font-medium">خطوط منحنی نرم (Smooth Curves)</span>
              </label>
            </div>
          </div>
        </div>
      )}

      {/* 5. Metric Tabs Switcher */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-2 text-xs font-bold overflow-x-auto">
        <button
          type="button"
          onClick={() => setActiveView('monthly_trend')}
          className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 ${
            activeView === 'monthly_trend'
              ? 'bg-emerald-600 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <TrendingUp size={14} />
          <span>روند ماهانه درآمد، سود و هزینه‌ها</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveView('deal_types')}
          className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 ${
            activeView === 'deal_types'
              ? 'bg-emerald-600 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Layers size={14} />
          <span>سهم انواع معاملات (فروش، رهن، اجاره)</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveView('payment_methods')}
          className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 ${
            activeView === 'payment_methods'
              ? 'bg-emerald-600 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Coins size={14} />
          <span>روش‌های پرداخت و وصولی</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveView('expenses')}
          className={`px-3 py-1.5 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 ${
            activeView === 'expenses'
              ? 'bg-emerald-600 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Receipt size={14} />
          <span>تفکیک هزینه‌های جاری آژانس</span>
        </button>
      </div>

      {/* 6. Main Interactive Chart Display */}
      <div className="bg-slate-50/60 p-4 rounded-2xl border border-slate-100">
        {renderChart()}
      </div>

      {/* 7. Bottom Insight Summary & Deal Ledger Highlights */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 text-xs">
        <div className="bg-slate-50 p-3 rounded-xl border border-slate-200/80">
          <div className="text-slate-500 font-bold mb-1">حجم کل معاملات ثبت‌شده:</div>
          <div className="text-base font-extrabold text-slate-800 font-mono">
            {formatCurrency(totalContractVolume)} <span className="text-[10px] font-normal text-slate-500">تومان</span>
          </div>
        </div>

        <div className="bg-slate-50 p-3 rounded-xl border border-slate-200/80">
          <div className="text-slate-500 font-bold mb-1">بیشترین سهم درآمد کمیسیون:</div>
          <div className="text-base font-extrabold text-emerald-800">
            {dealTypesData.length > 0 ? dealTypesData[0].name : 'بدون معامله'}
          </div>
        </div>

        <div className="bg-slate-50 p-3 rounded-xl border border-slate-200/80">
          <div className="text-slate-500 font-bold mb-1">وضعیت تراز سودآوری:</div>
          <div className={`text-base font-extrabold ${netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
            {netProfit >= 0 ? 'مثبت و سودده ✨' : 'منفی (هزینه‌ها بالاتر از درآمد)'}
          </div>
        </div>
      </div>
    </div>
  );
};
